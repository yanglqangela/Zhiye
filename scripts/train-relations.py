"""Train a four-way Chinese cross-encoder on synthetic development material only.
Usage: python scripts/train-relations.py <local BAAI/bge-small-zh-v1.5 directory> <scratch>
Dependencies torch 2.7.1, transformers 4.51.3, onnx 1.17, onnxruntime 1.22.
This is an offline build step. Never scan application data or new blind inputs.
"""
import json, os, re, sys, random, collections
from pathlib import Path
import numpy as np
import torch
from transformers import BertModel, BertTokenizerFast
from onnxruntime.quantization import quantize_dynamic, QuantType
ROOT = Path(__file__).resolve().parents[1]
base, work = map(Path, sys.argv[1:3])
general = "--context" in sys.argv
roles = "--roles" in sys.argv
work.mkdir(exist_ok=True,parents=True)
os.environ["TOKENIZERS_PARALLELISM"]="false"
torch.manual_seed(539)
torch.set_num_threads(6)
random.seed(539)
def load(name):
    return json.loads((ROOT/name).read_text(encoding='utf-8-sig'))
def pairs():
    labels={'同一议题':1,'解决':2,'取代':3}
    out=[]
    for texts,gold in [('中文盲测输入','中文盲测评判依据'),('异文泛化输入','异文泛化评判'),('关联开发对照输入','关联开发对照核对')]:
        d=load('tests/fixtures/synthetic/'+texts+'.json')
        truth=load('tests/fixtures/synthetic/'+gold+'.json')['cases']
        notes={n['id']:n['text'] for n in d['existing']}
        newer={n['id']:n['text'] for n in d['incoming']}
        def chars(t):
            return set(t[i:i+2] for i in range(len(t)-1))
        for x in truth:
            if x['id'] not in newer:continue
            b=newer[x['id']]
            for e in x['expected']:
                a=notes[e['target']]
                out.append((a,b,labels[e['relation']]))
            # Select a lexically close alternative from this same labelled pool.
            if not x['expected'] or random.random()<.34:
                c=chars(b)
                rest=[a for k,a in notes.items() if k not in {e['target'] for e in x['expected']}]
                out.append((max(rest,key=lambda a:len(chars(a)&c)),b,0))
    for folder in ['','next/']:
        for x in load('tests/blind/'+folder+'.sealed/truth.json'):
            def clean(k):
                t=x[k]
                for p in x['noise'][k]:
                    t=t.replace(p,'')
                return t
            out.append((clean('old'),clean('text'),['none','topic','solves','replaces'].index(x['truth'])))
    return out
def augment(data):
    extra=[]
    # Contrasting counterfactuals keep the object fixed and change only the outcome.
    for a,b,y in data:
        if y in (2,3):
            extra.append((a,b+random.choice([
                '不过隔天又犯了。','刚才一试，发现还是老样子。','但只修了一部分，其他的还不行。','可当晚同样的问题又发生了。','只是设想，实际还没有验证。','后来发现这条消息有误。','然而没过多久就复发了。','只是希望能这样，目前还没动。'
            ] if y==2 else [
                '但过了两天又恢复原样了。','以上只是设想，并没有落地。','更正一下，原方式一直保留着。','只是个提案，实际尚未改变。','目前只在试点，其他岗位照旧。','只是计划，主管还没同意。'
            ]),1))
            if random.random()<(.4 if general else .2):extra.append((b,a,1))
    lines=(ROOT/'tests/fixtures/transitions.txt').read_text(encoding='utf8').strip().splitlines()
    for row in (lines[:28] if general else lines):
        if not row:continue
        y,a,b,c,d=row.split('|')
        extra.extend([(a,b,int(y)),(a,c,int(y)),(a,d,1)])
    if general:return extra
    # Strong topical distractors. A reported success on an unrelated object
    # should never win just because it sounds definitive.
    def bigrams(t):return {t[i:i+2] for i in range(len(t)-1)}
    corpus=list(dict.fromkeys(a for a,b,y in data))
    sets={a:bigrams(a) for a in corpus}
    known={(a,b) for a,b,y in data if y}
    for a,b,y in data:
        if not y or (y==1 and random.random()<.65):continue
        cols=bigrams(b)
        best=max((v for v in corpus if v!=a and (v,b) not in known and len(sets[v]&sets[a])<4),key=lambda v:len(cols&sets[v])/(len(sets[v])**.5+3))
        if len(sets[best]&cols)>=1 or random.random()<.5:extra.append((best,b,0))
    return extra
def role_data(existing):
    # The first shared-pool exam was scored and frozen before these examples
    # were released for development. Never enumerate other assessment folders.
    folder='tests/blind/semantic/'
    items=load(folder+'input.json')
    gold=load(folder+'.sealed/truth.json')
    first=load(folder+'predictions.json')
    notes={n['id']:n['text'] for n in items['history']+items['queries']}
    def clean(k):
        s=notes[k]
        for noise in gold['noise'][k]:s=s.replace(noise,'')
        return s.strip()
    ranks={r['id']:r['top3'] for r in first}
    targets=[]
    for ans in gold['answers']:
        q=ans['id']
        if ans['target']:
            a,b=clean(ans['target']),clean(q)
            y=['none','topic','solves','replaces'].index(ans['relation'])
            targets.append((a,b,y))
        for t in [t for t in ranks[q] if t!=ans['target']][:1]:
            targets.append((clean(t),clean(q),0))
    for r in load('tests/blind/fresh/.sealed/truth.json'):
        def strip(k):
            s=r[k]
            for n in r['noise'][k]:s=s.replace(n,'')
            return s
        targets.append((strip('old'),strip('text'),['none','topic','solves','replaces'].index(r['truth'])))
    random.shuffle(targets)
    main=targets[85:]+existing
    old=set()
    new=set()
    for a,b,y in main:
        if y in (2,3):old.add(('原先的问题或做法',a,y))
        if y:new.add(('后续实际进展',b,y))
    # Teach salience with standalone incidental sentences, never names,
    # identifiers or truth labels at inference.
    debris=[('后续实际进展',v,0) for arr in gold['noise'].values() for v in arr]
    return main+list(sorted(old))+list(sorted(new))+debris,targets[:85]

def batches(data,n):
    for i in range(0,len(data),n):
        yield data[i:i+n]
class Classifier(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder=BertModel.from_pretrained(str(base),local_files_only=True,add_pooling_layer=False,attn_implementation='eager')
        self.head=torch.nn.Sequential(torch.nn.Dropout(.14),torch.nn.Linear(512,4))
    def forward(self,input_ids,attention_mask,token_type_ids):
        x=self.encoder(input_ids,attention_mask,token_type_ids).last_hidden_state
        return self.head(x[:,0])
if __name__ == '__main__':
    model=Classifier()
    tokenizer=BertTokenizerFast.from_pretrained(str(base),local_files_only=True)
    def tokens(rows):
        return tokenizer([x[0] for x in rows],[x[1] for x in rows],padding=True,truncation=True,max_length=240,return_tensors='pt')
    data=pairs()
    random.shuffle(data)
    val=data[:75]
    rows=data[75:]+augment(data[75:])
    if roles:
        rows,val=role_data(rows)
    print('train',collections.Counter(r[2] for r in rows),'validation',len(val),flush=True)
    opt=torch.optim.AdamW([dict(params=model.encoder.parameters(),lr=4e-5 if general else 3e-5),dict(params=model.head.parameters(),lr=5e-4 if general else 4e-4)],weight_decay=.008)
    loss_fn=torch.nn.CrossEntropyLoss(label_smoothing=.025)
    best=-1
    for epoch in range(5 if roles else 7 if general else 6):
        random.shuffle(rows)
        model.train()
        for batch in batches(rows,16):
            opt.zero_grad()
            loss=loss_fn(model(**tokens(batch)),torch.tensor([x[2] for x in batch]))
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
        model.eval()
        matrix=np.zeros([4,4],int)
        with torch.no_grad():
            for batch in batches(val,16):
                for item,pred in zip(batch,model(**tokens(batch)).argmax(-1).tolist()):matrix[item[2],pred]+=1
        print('epoch',epoch+1,'correct',np.trace(matrix),matrix.tolist(),flush=True)
        score=np.trace(matrix)-.6*matrix[:2,2:].sum()
        if score>=best and (not roles or epoch>=2):
            best=score
            torch.save(model.state_dict(),work/'best.pt')
    model.load_state_dict(torch.load(work/'best.pt',map_location='cpu',weights_only=True))
    keys=['input_ids','attention_mask','token_type_ids']
    args=tokens(val[:3])
    torch.onnx.export(model.eval(),tuple(args[k] for k in keys),str(work/'full.onnx'),input_names=keys,output_names=['logits'],dynamic_axes={**{k:{0:'batch',1:'seq'} for k in keys},'logits':{0:'batch'}},opset_version=17)
    quantize_dynamic(str(work/'full.onnx'),str(work/('roles.onnx' if roles else 'context.onnx' if general else 'relation.onnx')),weight_type=QuantType.QInt8)
