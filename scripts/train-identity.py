"""Offline identity verification. Use the locally trained NLI tail and
previously released synthetic records. No production notes or test discovery.
python scripts/train-identity.py nli scratch/identity scratch/scope/tail.pt
"""
from pathlib import Path
import random,sys,runpy,time
import torch
from torch import nn
import numpy as np
from onnxruntime.quantization import quantize_dynamic, QuantType
src=runpy.run_path(str(Path(__file__).with_name("train-entailment.py")))
root,base,work,load,batches=[src[k] for k in ("root","base","work","load","batches")]
def pairs():
    rows,old=src["data"]()
    rows=[(a,b,int(t>0)) for a,b,t in rows+old if t<4]
    # Keep some ordinary topical negatives. Oversample semantically close
    # distractors, especially objects with a shared incident and result.
    rows=random.sample(rows,1600)
    valid=[]
    for n,line in enumerate((root/"tests/fixtures/disambiguation.txt").read_text(encoding="utf8").splitlines()):
        x,y,z,left,right=line.split("|")
        for a,b in [(x,y),(y,x),(x,x),(z,z),(x,z),(y,z),(z,y),(z,x)]:
            rows.append((left.format(a),right.format(b),int((a==z)==(b==z))))
    folder="tests/blind/paired/"
    notes=load(folder+"input.json")
    gold=load(folder+".sealed/truth.json")
    ranks={q["id"]:q["top3"] for q in load(folder+"predictions.json")}
    texts={x["id"]:x["text"] for x in notes["history"]+notes["queries"]}
    def core(k):
        t=texts[k]
        for v in gold["noise"][k]:t=t.replace(v,"")
        return t.strip()
    for i,item in enumerate(gold["answers"]):
        dest=valid if i%4==0 else rows
        query=item["id"]
        target=item["target"]
        if target:dest.append((core(target),core(query),1))
        if ranks[query] and not target:
            dest.append((core(ranks[query][0]),core(query),0))
    # Identical actions on distinct things vs. paraphrases of a single one.
    groups=[("姑父","姨父"),("姐姐","哥哥"),("店里","家里"),("前厅","后厅"),("南校区","北校区"),
      ("厨房","阳台"),("客厅","主卧"),("爸妈家","舅舅家"),("周老师","陆老师"),("青山队","青湖队"),
      ("丁班","甲班"),("主楼","副楼"),("走廊","楼梯间"),("舞蹈组","乐器组"),("A38","A83"),("A室","B室"),
      ("江南街","江北街"),("北边","南边"),("小王","老王"),("上半年","下半年"),("东城","西城")]
    for x,y in random.sample([(a,b) for a,b,t in rows if t and len(a)<32],180):
        here,there=random.choice(groups)
        rows.extend([(here+"的"+x,there+"的"+y,0),(here+"的"+x,here+"的"+y,1)])
    return rows,valid

def train():
    rows,held=pairs()
    print("identity pairs",len(rows),len(held),flush=True)
    torch.manual_seed(140)
    model=src["Pair"]()
    model.load_state_dict(torch.load(sys.argv[3],map_location="cpu",weights_only=True),strict=False)
    head=nn.Linear(768,2)
    with torch.no_grad():
        for x,y in zip(head.parameters(),model.head[1].parameters()):x.copy_(y[:2])
    model.head[1]=head
    tok=src["BertTokenizerFast"](vocab_file=str(base/"vocab.txt"),do_lower_case=False)
    def tokens(batch):
        return tok([x[0] for x in batch],[x[1] for x in batch],padding=True,truncation=True,max_length=256,return_tensors="pt")
    def cache(data):
        out=[]
        model.eval()
        with torch.no_grad():
            for group in batches(sorted(data,key=lambda x:len(x[0])+len(x[1])),24):
                inputs=tokens(group)
                h=model.initial(**inputs)
                for a,m,r in zip(h,inputs["attention_mask"],group):
                    out.append((a[:int(m.sum())].clone(),r[2]))
        return out
    def compute(batch):
        x=nn.utils.rnn.pad_sequence([v[0] for v in batch],batch_first=True)
        mask=torch.arange(x.shape[1])[None,:]<torch.tensor([len(v[0]) for v in batch])[:,None]
        return model.tail(x,mask),torch.tensor([v[1] for v in batch])
    tr,va=cache(rows),cache(held)
    print("cached",int(time.time()-src["start"]),flush=True)
    opt=torch.optim.AdamW([dict(params=[p for p in model.bert.parameters() if p.requires_grad],lr=3e-5),
        dict(params=model.head.parameters(),lr=1.8e-4)],weight_decay=.015)
    n=20
    epochs=3
    schedule=torch.optim.lr_scheduler.CosineAnnealingLR(opt,epochs*((len(tr)+n-1)//n),eta_min=1e-6)
    best=float("inf")
    for epoch in range(epochs):
        random.shuffle(tr)
        tr.sort(key=lambda r:len(r[0])//20)
        groups=list(batches(tr,n))
        random.shuffle(groups)
        model.train()
        for group in groups:
            opt.zero_grad()
            z,y=compute(group)
            loss=nn.functional.cross_entropy(z,y,label_smoothing=.012)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
            schedule.step()
        score=0
        matrix=np.zeros([2,2],int)
        model.eval()
        with torch.no_grad():
            for group in batches(va,16):
                z,y=compute(group)
                score+=float(nn.functional.cross_entropy(z,y,reduction="sum"))
                for k,j in zip(y,z.argmax(1)):matrix[int(k),int(j)]+=1
        print(epoch,int(time.time()-src["start"]),round(score,2),matrix.tolist(),flush=True)
        if score<best:
            best=score
            torch.save({k:v for k,v in model.named_parameters() if v.requires_grad},work/"tail.pt")
    model.load_state_dict(torch.load(work/"tail.pt",map_location="cpu",weights_only=True),strict=False)
    args=tokens(held[:3])
    keys=["input_ids","attention_mask","token_type_ids"]
    torch.onnx.export(model.eval(),tuple(args[k] for k in keys),str(work/"full.onnx"),input_names=keys,output_names=["logits"],dynamic_axes={**{k:{0:"batch",1:"seq"} for k in keys},"logits":{0:"batch"}},opset_version=17)
    quantize_dynamic(str(work/"full.onnx"),str(work/"identity.onnx"),per_channel=True,reduce_range=True,weight_type=QuantType.QInt8)
    import onnxruntime as ort
    for name in ("full","identity"):
        opt=ort.SessionOptions()
        opt.intra_op_num_threads=3
        session=ort.InferenceSession(str(work/(name+".onnx")),opt,providers=["CPUExecutionProvider"])
        matrix=np.zeros([2,2],int)
        for group in batches(held,3):
            out=session.run(None,{k:t.numpy() for k,t in tokens(group).items()})[0]
            for row,col in zip(group,out.argmax(1)):matrix[row[2],col]+=1
        print(name,matrix.tolist(),flush=True)
if __name__=="__main__":train()
