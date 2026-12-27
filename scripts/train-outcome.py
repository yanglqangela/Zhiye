"""Train an independent conditional classifier without the earlier role prompts.
Offline usage: python scripts/train-outcome.py base scratch/outcome
"""
import runpy,random,math,collections
from pathlib import Path
import numpy as np
import torch
from torch import nn
from onnxruntime.quantization import quantize_dynamic,QuantType
source=runpy.run_path(str(Path(__file__).with_name('train-judgment.py')))
lib=source['lib']
base,work,batches=lib['base'],lib['work'],lib['batches']
rows,valid=source['dataset']()
rows=[r for r in rows if r[2]]
valid=[r for r in valid if r[2]]
for line in (lib['ROOT']/'tests/fixtures/closure.txt').read_text(encoding='utf8').splitlines():
    if not line:continue
    y,a,b,c=line.split('|')
    rows.extend([(a,b,int(y)),(a,c,1)])
# Reverse causality should not license the strong category.
for a,b,y in random.sample([x for x in rows if x[2]>1],80):
    rows.append((b,a,1))
print(collections.Counter(x[2] for x in rows),len(valid),flush=True)
torch.manual_seed(426)
model=lib['Classifier']()
model.head=nn.Sequential(nn.Dropout(.12),nn.Linear(512,3))
tokenizer=lib['BertTokenizerFast'].from_pretrained(str(base),local_files_only=True)
def tokens(rows):
    return tokenizer([x[0] for x in rows],[x[1] for x in rows],padding=True,truncation=True,max_length=240,return_tensors='pt')
opt=torch.optim.AdamW([dict(params=model.encoder.parameters(),lr=4e-5),dict(params=model.head.parameters(),lr=5e-4)],weight_decay=.008)
num=6
schedule=torch.optim.lr_scheduler.CosineAnnealingLR(opt,num*math.ceil(len(rows)/16),eta_min=2e-6)
best=-1e9
for epoch in range(num):
    random.shuffle(rows)
    model.train()
    for batch in batches(rows,16):
        opt.zero_grad()
        z=model(**tokens(batch))
        y=torch.tensor([r[2]-1 for r in batch])
        loss=nn.functional.cross_entropy(z,y,label_smoothing=.015)
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(),1.)
        opt.step()
        schedule.step()
    model.eval()
    matrix=np.zeros((3,3),int)
    quality=0
    with torch.no_grad():
        for batch in batches(valid,16):
            for row,p in zip(batch,model(**tokens(batch)).softmax(-1)):
                matrix[row[2]-1,p.argmax()]+=1
                quality+=math.log(.01+float(p[row[2]-1]))
    print('epoch',epoch+1,'correct',np.trace(matrix),matrix.tolist(),round(quality,2),flush=True)
    if quality>best:
        best=quality
        torch.save(model.state_dict(),work/'best.pt')
model.load_state_dict(torch.load(work/'best.pt',map_location='cpu',weights_only=True))
keys=['input_ids','attention_mask','token_type_ids']
args=tokens(valid[:3])
torch.onnx.export(model.eval(),tuple(args[k] for k in keys),str(work/'full.onnx'),input_names=keys,output_names=['logits'],dynamic_axes={**{k:{0:'batch',1:'seq'} for k in keys},'logits':{0:'batch'}},opset_version=17)
quantize_dynamic(str(work/'full.onnx'),str(work/'outcome.onnx'),weight_type=QuantType.QInt8)
