"""Share the frozen NLI prefix at deployment. Both inputs must be quantized
with the same toolchain. Verify both output heads after graph composition.
Usage: python scripts/merge-entailment.py <scratch/identity/identity.onnx> <output>
"""
from pathlib import Path
import hashlib,sys
import numpy as np
import onnx
from onnx import helper
import onnxruntime as ort

root=Path(__file__).resolve().parents[1]
prior=root/"archive/paired-assessment/models/entailment.onnx"
assert hashlib.sha256(prior.read_bytes()).hexdigest()=="c9ff7c501681fb9772fff64cdd4d5bd44f76d312b7d862f5d86e225310031d09"
fresh,dest=map(Path,sys.argv[1:3])
assert dest.resolve() not in (prior.resolve(),fresh.resolve())
current=onnx.load(fresh)
frozen=onnx.load(prior)
g=current.graph
assert g.output[0].type.tensor_type.shape.dim[1].dim_value==2
# Reuse a node only if the serialized computation and every input match.
# Rename any node whose transitive closure touches a distinct parameter.
names={v.name:v.name for v in g.input}
weights={v.name:v for v in g.initializer}
nodes={n.name:n for n in g.node}
for v in frozen.graph.initializer:
    key=v.name
    if key in weights and weights[key]==v:
        names[key]=key
    else:
        v.name="passage/"+key
        names[key]=v.name
        g.initializer.append(v)
for node in frozen.graph.node:
    if node.name in nodes and nodes[node.name]==node and all(names[s]==s for s in node.input if s):
        names.update({s:s for s in node.output})
        continue
    node.name="passage/"+node.name
    for i,s in enumerate(node.input):
        if s:node.input[i]=names[s]
    for i,s in enumerate(node.output):
        if s:
            names[s]="passage/"+s
            node.output[i]=names[s]
    g.node.append(node)
g.node.append(helper.make_node("Concat",["logits",names[frozen.graph.output[0].name]],["combined"],axis=1))
g.output[0].name="combined"
g.output[0].type.tensor_type.shape.dim[1].dim_value=21
onnx.checker.check_model(current)
onnx.save(current,dest)
assert dest.stat().st_size<168*1024*1024
opts=ort.SessionOptions()
opts.intra_op_num_threads=3
def session(path):
    return ort.InferenceSession(str(path),opts,providers=["CPUExecutionProvider"])
a,b,c=map(session,(fresh,prior,dest))
rng=np.random.default_rng(519)
for n,m in [(1,9),(3,49),(7,58),(2,164)]:
    x=rng.integers(1,20000,(n,m),dtype=np.int64)
    mask=np.ones_like(x)
    mask[0,-2:]=0
    kinds=np.zeros_like(x)
    kinds[:,m//2:]=1
    feeds=dict(input_ids=x,attention_mask=mask,token_type_ids=kinds)
    left,right,both=(s.run(None,feeds)[0] for s in (a,b,c))
    np.testing.assert_allclose(both,np.column_stack((left,right)),rtol=1e-4,atol=1e-4)
print(dest.stat().st_size,"bytes. Both classifiers verified.")
