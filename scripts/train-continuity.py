"""Train next-sentence coherence from labelled asides and synthetic changes
of subject. python scripts/train-continuity.py base scratch roles/best.pt
Uses the same offline environment as train-relations.py.
"""
from pathlib import Path
import torch,sys,re,runpy,collections,random,math
import numpy as np
from torch import nn
from onnxruntime.quantization import quantize_dynamic,QuantType
lib=runpy.run_path(str(Path(__file__).with_name('train-relations.py')))
base,work,load,root,batches=[lib[k] for k in ('base','work','load','ROOT','batches')]
random.seed(232)
torch.manual_seed(232)
torch.set_num_threads(4)
def corpus():
    train,valid,main=[],[],[]
    def split(t):
        return [s.strip() for s in re.split(r'(?<=[。！？；!?;])',t) if s.strip()]
    def add(text,noise,out):
        parts=split(text)
        marks=[any(s in n or n in s for n in noise if n) for s in parts]
        for a,b,x,y in zip(parts,parts[1:],marks,marks[1:]):
            if min(len(a),len(b))>=3:out.append((a,b,int(not (x or y))))
        if out is train:main.extend([s for s,m in zip(parts,marks) if not m])
    for name in ["semantic","holdout","judgment"]:
        d="tests/blind/"+name+"/"
        gold=load(d+".sealed/truth.json")
        items=load(d+"input.json")
        reserve={k for i,r in enumerate(gold["answers"]) if name=="judgment" and i%4==0 for k in (r["id"],r["target"])}
        for q in items["history"]+items["queries"]:
            add(q["text"],gold["noise"][q["id"]],valid if q["id"] in reserve else train)
    for name in ["","next/","fresh/"]:
        for item in load("tests/blind/"+name+".sealed/truth.json"):
            for k in ["old","text"]:add(item[k],item["noise"][k],train)
    for a,b,y in lib["pairs"]():
        if y:
            for s in [a,b]:add(s,[],train)
    # Create independent boundary examples, including statements without any
    # words shared with the preceding clause. Preserve original punctuation.
    joined=[]
    for t in sorted(set(main)):
        parts=re.split("[，,]",t)
        if len(parts)>1 and len(t)>16:
            i=random.randrange(1,len(parts))
            a,b="，".join(parts[:i]),"，".join(parts[i:])
            if min(len(a),len(b))>=5:joined.append((a+random.choice("。。；！"),b,1))
    random.shuffle(joined)
    train+=joined[:650]
    # Don't let length or a declarative tone label a second statement.
    for i in range(260):
        a,b=random.sample(main,2)
        if a!=b:train.append((a,b,0))
    return list(dict.fromkeys(train)),valid
def main():
    rows,val=corpus()
    print("boundary",collections.Counter(x[2] for x in rows),collections.Counter(x[2] for x in val),flush=True)
    model=lib["Classifier"]()
    model.load_state_dict(torch.load(sys.argv[3],map_location="cpu",weights_only=True))
    model.head=nn.Sequential(nn.Dropout(.12),nn.Linear(512,2))
    model.encoder.embeddings.requires_grad_(False)
    model.encoder.encoder.layer[:2].requires_grad_(False)
    tok=lib["BertTokenizerFast"].from_pretrained(str(base),local_files_only=True)
    def tokens(rows):
        return tok([r[0] for r in rows],[r[1] for r in rows],padding=True,truncation=True,max_length=224,return_tensors="pt")
    opt=torch.optim.AdamW([dict(params=[p for p in model.encoder.parameters() if p.requires_grad],lr=5e-5),dict(params=model.head.parameters(),lr=6e-4)],weight_decay=.01)
    epochs=4
    schedule=torch.optim.lr_scheduler.CosineAnnealingLR(opt,epochs*math.ceil(len(rows)/20),eta_min=2e-6)
    loss=nn.CrossEntropyLoss(label_smoothing=.02)
    best=-1e8
    for epoch in range(epochs):
        model.train()
        random.shuffle(rows)
        rows.sort(key=lambda r:(len(r[0])+len(r[1]))//18)
        groups=list(batches(rows,20));random.shuffle(groups)
        for batch in groups:
            opt.zero_grad()
            z=model(**tokens(batch))
            loss(z,torch.tensor([r[2] for r in batch])).backward()
            nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
            schedule.step()
        model.eval()
        matrix=np.zeros([2,2],int)
        score=0
        with torch.no_grad():
            for batch in batches(val,20):
                for r,p in zip(batch,model(**tokens(batch)).softmax(-1)):
                    matrix[r[2],int(p[1]>.75)]+=1
                    score+=float(torch.log(p[r[2]]+.01))*(2 if not r[2] else 1)
        print(epoch+1,matrix.tolist(),score,flush=True)
        if score>best:
            best=score
            torch.save(model.state_dict(),work/'best.pt')
    model.load_state_dict(torch.load(work/'best.pt',map_location='cpu',weights_only=True))
    keys=['input_ids','attention_mask','token_type_ids']
    args=tokens(val[:3])
    torch.onnx.export(model.eval(),tuple(args[k] for k in keys),str(work/'full.onnx'),input_names=keys,output_names=['logits'],dynamic_axes={**{k:{0:'batch',1:'seq'} for k in keys},'logits':{0:'batch'}},opset_version=17)
    quantize_dynamic(str(work/'full.onnx'),str(work/'continuity.onnx'),weight_type=QuantType.QInt8)
if __name__=='__main__':main()
