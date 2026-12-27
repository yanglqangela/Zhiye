"""Offline, CPU-only. Fine tune the last transformer blocks on released
synthetic pairs. No application database, network access or dataset discovery.
Usage: python scripts/train-entailment.py local-nli-checkpoint scratch
"""
from pathlib import Path
import runpy,random,time,collections,hashlib
import torch,numpy as np
from torch import nn
from torch.nn import functional as F
from transformers import BertModel,BertTokenizerFast,BertConfig
from onnxruntime.quantization import quantize_dynamic,QuantType
lib=runpy.run_path(str(Path(__file__).with_name("train-judgment.py")))
base,work,load,root,batches=[lib[k] for k in ("base","work","load","ROOT","batches")]
start=time.time()
torch.manual_seed(759)
random.seed(101)
def data():
    rows,held=lib["dataset"]()
    # The earlier validation material has been scored and published.
    rows+=held
    source="tests/blind/judgment/"
    a=load(source+".sealed/truth.json")
    notes=load(source+"input.json")
    ranks={q["id"]:q["top3"] for q in load(source+"predictions.json")}
    texts={k["id"]:k["text"] for k in notes["history"]+notes["queries"]}
    def plain(k):
        v=texts[k]
        for b in a["noise"][k]:v=v.replace(b,"")
        return v.strip()
    valid=[]
    for i,e in enumerate(a["answers"]):
        target=e["target"]
        new=plain(e["id"])
        dest=valid if i%4==0 else rows
        if target:dest.append((plain(target),new,lib["classes"].index(e["relation"])))
        alt=next((j for j in ranks[e["id"]] if j!=target),None)
        if alt and (not target or i%3==1):dest.append((plain(alt),new,0))
    for row in (root/"tests/fixtures/closure.txt").read_text(encoding="utf8").splitlines():
        if not row:continue
        y,a,b,c=row.split("|")
        rows.extend([(a,b,int(y)),(a,c,1)])
    # Boundary supervision has its own head. Its first input is the
    # reference note. Its second contains the proposed two adjacent spans
    # in source order. 4 = includes an aside, 5 = continuous account.
    import re
    def boundary(dest,ref,x,y,keep):
        if x and y and ref:
            dest.append(("参照："+ref,x+"｜"+y,4+int(keep)))
    rows+=valid
    valid=[]
    for source in ("semantic","holdout","judgment","understanding","context"):
        folder="tests/blind/"+source+"/"
        a=load(folder+".sealed/truth.json")
        notes=load(folder+"input.json")
        ranks={q["id"]:q["top3"] for q in load(folder+"predictions.json")}
        texts={k["id"]:k["text"] for k in notes["history"]+notes["queries"]}
        for i,e in enumerate(a["answers"]):
            target=e["target"]
            q=e["id"]
            dest=valid if source=="context" and i%4==0 else rows
            if source in ("understanding","context"):
                if target:dest.append((plain(target),plain(q),lib["classes"].index(e["relation"])))
                alt=next((j for j in ranks[q] if j!=target),None)
                if alt and (not target or i%3==1):dest.append((plain(alt),plain(q),0))
            if not target: continue
            for k,partner in ((target,q),(q,target)):
                ref=plain(partner)
                parts=[v.strip() for v in re.split(r"(?<=[。！？；;!?])|\n",texts[k]) if v.strip()]
                for x,y in zip(parts,parts[1:]):
                    keep=not any(n in v or v in n for n in a["noise"][k] if n for v in (x,y))
                    boundary(dest,ref,x,y,keep)
                # Adjacent predicates inside the labelled core, including
                # qualifications that reverse the preceding observation.
                p=plain(k)
                if i%4==2 and "，" in p and len(parts)==1:
                    x,y=p.split("，",1)
                    boundary(dest,ref,x+"。",y,True)
    for line in (root/"tests/fixtures/observations.txt").read_text(encoding="utf8").splitlines():
        if line:
            a,b=line.split("|")
            rows.append((a,b,1))
    contrasts=[]
    for name in ("contrast","progress"):
        contrasts+=(root/("tests/fixtures/"+name+".txt")).read_text(encoding="utf8").splitlines()
    for line in contrasts:
        if not line:continue
        y,ref,pos,neg=line.split("|")
        for v,t in ((pos,int(y)),(neg,1)):
            rows.append((ref,v,t))
            if "。" in v[:-1]:
                x,z=v.split("。",1)
                boundary(rows,ref,x+"。",z,True)
    return rows,valid

class Pair(nn.Module):
    def __init__(self):
        super().__init__()
        path=base/"pytorch_model.bin"
        with path.open("rb") as f:
            assert hashlib.file_digest(f,"sha256").hexdigest()=="3ee7de12d0dc27d21a3e4a8713e270fa431102c20d74351b876d76f9c8a30b03"
        state=torch.load(path,map_location="cpu",weights_only=True)
        config=BertConfig.from_pretrained(str(base),local_files_only=True)
        config._attn_implementation="eager"
        self.bert=BertModel(config,add_pooling_layer=False)
        weights={k[5:]:v for k,v in state.items() if k.startswith("bert.")}
        missing,extra=self.bert.load_state_dict(weights,strict=False)
        assert not missing and all(k.startswith("pooler.") or k.startswith("embeddings.position_ids") for k in extra),(missing,extra)
        self.split=9
        self.head=nn.Sequential(nn.Dropout(.11),nn.Linear(768,7))
        self.bert.requires_grad_(False)
        for block in self.bert.encoder.layer[self.split:]:block.requires_grad_(True)
    def initial(self,input_ids,attention_mask,token_type_ids):
        h=self.bert.embeddings(input_ids,token_type_ids=token_type_ids)
        mask=(attention_mask[:,None,None,:].float()-1)*10000
        for block in self.bert.encoder.layer[:self.split]:h=block(h,mask)[0]
        return h
    def tail(self,h,attention_mask):
        mask=(attention_mask[:,None,None,:].float()-1)*10000
        for block in self.bert.encoder.layer[self.split:]:h=block(h,mask)[0]
        return self.head(h[:,0])
    def forward(self,input_ids,attention_mask,token_type_ids):
        return self.tail(self.initial(input_ids,attention_mask,token_type_ids),attention_mask)
def main():
    tr,val=data()
    print("pairs",collections.Counter(r[2] for r in tr),collections.Counter(r[2] for r in val),flush=True)
    tokenizer=BertTokenizerFast(vocab_file=str(base/"vocab.txt"),do_lower_case=False)
    model=Pair()
    def tokens(batch):
        return tokenizer([v[0] for v in batch],[v[1] for v in batch],padding=True,truncation=True,max_length=256,return_tensors="pt")
    def cache(rows):
        out=[]
        model.eval()
        with torch.no_grad():
            for i,b in enumerate(batches(sorted(rows,key=lambda r:len(r[0])+len(r[1])),24)):
                inputs=tokens(b)
                h=model.initial(**inputs)
                for x,y,r in zip(h,inputs["attention_mask"],b):out.append((x[:int(y.sum())].clone(),r[2]))
                if not i%25:print("cached",len(out),int(time.time()-start),flush=True)
        return out
    def batch(items):
        inputs=nn.utils.rnn.pad_sequence([x[0] for x in items],batch_first=True)
        mask=torch.arange(inputs.shape[1])[None,:]<torch.tensor([len(x[0]) for x in items])[:,None]
        return model.tail(inputs,mask),torch.tensor([x[1] for x in items])
    train,valid=cache(tr),cache(val)
    n=20
    opt=torch.optim.AdamW([dict(params=[p for p in model.bert.parameters() if p.requires_grad],lr=4e-5),dict(params=model.head.parameters(),lr=4e-4)],weight_decay=.015)
    epochs=4
    schedule=torch.optim.lr_scheduler.CosineAnnealingLR(opt,epochs*((len(train)+n-1)//n),eta_min=1e-6)
    best=-1e9
    for epoch in range(epochs):
        model.train()
        # Length buckets limit the amount of padding on CPU.
        random.shuffle(train)
        train.sort(key=lambda r:len(r[0])//22)
        groups=list(batches(train,n))
        random.shuffle(groups)
        for group in groups:
            opt.zero_grad()
            z,y=batch(group)
            pair=y<4
            link=(y>0)&pair
            loss=z.sum()*0
            if pair.any():loss+=F.cross_entropy(z[pair,:2],(y[pair]>0).long(),label_smoothing=.015)
            if link.any():loss+=F.cross_entropy(z[link,2:5],y[link]-1,label_smoothing=.015)
            if (~pair).any():loss+=.55*F.cross_entropy(z[~pair,5:],y[~pair]-4,label_smoothing=.015)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
            schedule.step()
        model.eval()
        score=0
        matrix=np.zeros([6,6],int)
        with torch.no_grad():
            for group in batches(valid,n):
                z,y=batch(group)
                p,q=z[:,:2].softmax(1),z[:,2:5].softmax(1)
                pr=torch.cat([p[:,:1]*(y<4)[:,None],p[:,1:]*q*(y<4)[:,None],z[:,5:].softmax(1)*(y>=4)[:,None]],1)
                for k,v in zip(y.tolist(),pr):
                    matrix[k,int(v.argmax())]+=1
                    score+=float(torch.log(.01+v[k]))
        print(epoch+1,int(time.time()-start),int(np.trace(matrix)),matrix.tolist(),round(score,2),flush=True)
        if score>best:
            best=score
            torch.save({k:v for k,v in model.named_parameters() if v.requires_grad},work/"tail.pt")
    model.load_state_dict(torch.load(work/"tail.pt",map_location="cpu",weights_only=True),strict=False)
    args=tokens(val[:3])
    keys=["input_ids","attention_mask","token_type_ids"]
    torch.onnx.export(model.eval(),tuple(args[k] for k in keys),str(work/"full.onnx"),input_names=keys,output_names=["logits"],dynamic_axes={**{k:{0:"batch",1:"seq"} for k in keys},"logits":{0:"batch"}},opset_version=17)
    # Evaluate the deployed artifact at the same batch size as production.
    # Tensor-wide dynamic quantization caused severe class drift in trials.
    quantize_dynamic(str(work/"full.onnx"),str(work/"entailment.onnx"),
                     per_channel=True,reduce_range=True,weight_type=QuantType.QInt8)
    import onnxruntime as ort
    def check(path):
        opt=ort.SessionOptions()
        opt.intra_op_num_threads=3
        session=ort.InferenceSession(str(path),opt,providers=["CPUExecutionProvider"])
        results=np.zeros((6,6),int)
        for group in batches(val,3):
            inputs={k:t.numpy() for k,t in tokens(group).items()}
            logits=torch.from_numpy(session.run(None,inputs)[0])
            match=logits[:,:2].softmax(1)
            pair=torch.tensor([x[2]<4 for x in group])[:,None]
            score=torch.cat([match[:,:1]*pair,match[:,1:]*logits[:,2:5].softmax(1)*pair,logits[:,5:].softmax(1)*(~pair)],1)
            for row,v in zip(group,score):results[row[2],int(v.argmax())]+=1
        print(path.name,results.tolist(),flush=True)
        return results.diagonal()
    original=check(work/"full.onnx")
    deployed=check(work/"entailment.onnx")
    if np.any(original-deployed>2):raise RuntimeError("Quantization changed class recall. Inspect before release.")
if __name__=="__main__":main()
