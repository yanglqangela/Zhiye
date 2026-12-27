"""Offline training only. Same pinned tools as train-relations.py.
python scripts/train-judgment.py base scratch scratch/roles/best.pt
Never discover datasets by scanning the filesystem.
"""
import runpy,sys,random,collections,math
from pathlib import Path
import torch
import numpy as np
from torch import nn
from torch.nn import functional as F
from onnxruntime.quantization import quantize_dynamic, QuantType
lib=runpy.run_path(str(Path(__file__).with_name('train-relations.py')))
ROOT,load,base,work,batches=(lib[k] for k in ['ROOT','load','base','work','batches'])
classes=['none','topic','solves','replaces']
def shared(name):
    folder='tests/blind/'+name+'/'
    gold=load(folder+'.sealed/truth.json')
    d=load(folder+'input.json')
    notes={n['id']:n['text'] for n in d['queries']+d['history']}
    ranks={n['id']:n['top3'] for n in load(folder+'predictions.json')}
    def clean(k):
        s=notes[k]
        for v in gold['noise'][k]:s=s.replace(v,'')
        return s.strip()
    rows,valid=[],[]
    for i,n in enumerate(gold['answers']):
        # Group all candidates for every fourth published query together.
        dest=valid if name=='holdout' and i%4==0 else rows
        q=n['id']
        b=clean(q)
        if n['target']:dest.append((clean(n['target']),b,classes.index(n['relation'])))
        other=next((t for t in ranks[q] if t!=n['target']),None)
        if other and (not n['target'] or i%3==1):
            dest.append((clean(other),b,0))
    return rows,valid
def dataset():
    rows=lib['pairs']()
    for x in load('tests/blind/fresh/.sealed/truth.json'):
        def clean(k):
            s=x[k]
            for v in x['noise'][k]:s=s.replace(v,'')
            return s
        rows.append((clean('old'),clean('text'),classes.index(x['truth'])))
    first,_=shared('semantic')
    last,valid=shared('holdout')
    rows+=first+last
    for line in (ROOT/'tests/fixtures/transitions.txt').read_text(encoding='utf8').splitlines():
        if not line:continue
        y,a,b,c,d=line.split('|')
        rows.extend([(a,b,int(y)),(a,c,int(y)),(a,d,1)])
    for line in (ROOT/'tests/fixtures/outcomes.txt').read_text(encoding='utf8').splitlines():
        if not line:continue
        y,a,b,c,d=line.split('|')
        rows.extend([(a,b,int(y)),(a,c,1),(a,d,0)])
    # Counterfactuals. Keep the action constant but relocate one participant,
    # and include positive controls that share a qualifier on both sides.
    for a,b,y in random.sample([r for r in rows if r[2]],125):
        p,q=random.choice([('城北','城南'),('老家','宿舍'),('楼下','楼上'),('银杏','樱桃'),('东区','西区'),('南馆','北馆'),('小苏','小方'),('家里','店里'),('爷爷','奶奶'),('摄影组','编剧组'),('青山校区','新河校区'),('宿舍','教室'),('二期','三期'),('一楼','四楼'),('南侧','北侧')])
        rows.extend([(p+'的'+a,q+'的'+b,0),(p+'的'+a,p+'的'+b,y)])
    return rows,valid

class Judge(nn.Module):
    def __init__(self):
        super().__init__()
        initial=lib['Classifier']()
        initial.load_state_dict(torch.load(sys.argv[3],map_location='cpu',weights_only=True))
        self.encoder=initial.encoder
        self.match=nn.Linear(512,2)
        self.effect=nn.Linear(512,3)
        self.detail=nn.Linear(1024,3)
        self.drop=nn.Dropout(.14)
    def forward(self,input_ids,attention_mask,token_type_ids):
        x=self.encoder(input_ids,attention_mask,token_type_ids).last_hidden_state
        def pool(mask):
            m=(attention_mask*mask).unsqueeze(-1).float()
            return (x*m).sum(1)/m.sum(1).clamp_min(1)
        # Whether two events match is supervised even for hard negatives.
        # Only actual matches supervise the conditional relationship head.
        cls=self.drop(x[:,0])
        segments=self.drop(torch.cat([pool(1-token_type_ids),pool(token_type_ids)],1))
        return torch.cat([self.match(cls),self.effect(cls),self.detail(segments)],1)
def train():
    rows,val=dataset()
    print(collections.Counter(x[2] for x in rows),len(val),flush=True)
    model=Judge()
    tokenizer=lib['BertTokenizerFast'].from_pretrained(str(base),local_files_only=True)
    def tokens(rows):
        return tokenizer([x[0] for x in rows],[x[1] for x in rows],padding=True,truncation=True,max_length=240,return_tensors='pt')
    opt=torch.optim.AdamW([dict(params=model.encoder.parameters(),lr=2.2e-5),
        dict(params=[p for n,p in model.named_parameters() if not n.startswith('encoder.')],lr=5e-4)],weight_decay=.01)
    epochs=6
    scheduler=torch.optim.lr_scheduler.CosineAnnealingLR(opt,epochs*math.ceil(len(rows)/16),eta_min=2e-6)
    best=-1e9
    for epoch in range(epochs):
        random.shuffle(rows)
        model.train()
        for batch in batches(rows,16):
            opt.zero_grad()
            z=model(**tokens(batch))
            y=torch.tensor([r[2] for r in batch])
            loss=F.cross_entropy(z[:,:2],(y>0).long(),label_smoothing=.02)
            if y.any():
                for a,k in [(2,1.),(5,.55)]:
                    loss=loss+k*F.cross_entropy(z[:,a:a+3],y-1,ignore_index=-1,label_smoothing=.02)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
            scheduler.step()
        model.eval()
        matrix=np.zeros((4,4),int)
        quality=0
        with torch.no_grad():
            for batch in batches(val,16):
                z=model(**tokens(batch))
                match=z[:,:2].softmax(-1)
                effect=((z[:,2:5]+z[:,5:])/2).softmax(-1)
                p=torch.cat([match[:,:1],match[:,1:]*effect],1)
                for row,v in zip(batch,p):
                    matrix[row[2],v.argmax()]+=1
                    quality+=math.log(.01+float(v[row[2]]))
        print('epoch',epoch+1,'correct',np.trace(matrix),matrix.tolist(),round(quality,2),flush=True)
        if quality>best:
            best=quality
            torch.save(model.state_dict(),work/'best.pt')
    model.load_state_dict(torch.load(work/'best.pt',map_location='cpu',weights_only=True))
    keys=['input_ids','attention_mask','token_type_ids']
    args=tokens(val[:3])
    torch.onnx.export(model.eval(),tuple(args[k] for k in keys),str(work/'full.onnx'),input_names=keys,output_names=['logits'],dynamic_axes={**{k:{0:'batch',1:'seq'} for k in keys},'logits':{0:'batch'}},opset_version=17)
    quantize_dynamic(str(work/'full.onnx'),str(work/'judgment.onnx'),weight_type=QuantType.QInt8)
if __name__=='__main__':train()
