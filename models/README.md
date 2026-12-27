# 织页离线语义模型

本版的 8 个 ONNX 文件在[私有仓库的 models-v1 发布页](https://github.com/yanglqangela/Zhiye/releases/tag/models-v1)。在项目根目录执行 `gh release download models-v1 --repo yanglqangela/Zhiye --pattern "*.onnx" --dir models` 即可下载。词表和校验清单随源码提供。

本目录不在网页资源清单内。运行时使用 ONNX Runtime 的 CPU 后端。每次进程首次启用语义功能时，先核对 artifacts.json 中的 SHA-256。模型缺失或异常会使本次推断失败，程序不会联网下载、调用远端替代服务或记录原文。

| 文件 | 来源与作用 |
|---|---|
| vocab.txt | [BAAI/bge-small-zh-v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5/tree/7999e1d3359715c523056ef9478215996d62a620) 的 WordPiece 词表 |
| encoder.onnx | [Xenova 的同模型 ONNX 量化版](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/75c43b069aac4d136ba6bc1122f995fedcfd2781/onnx) model_quantized.onnx，取 CLS 并归一化 |
| relation.onnx | 在上述 BAAI 权重上训练的四分类模型，增加了词面接近但对象不同的负例 |
| context.onnx | 同一基座的通用四分类模型 |
| roles.onnx | 在合成题上联合学习成对关系、原有问题或做法、后续状态和独立旁事 |
| judgment.onnx | 复用上述角色模型，分别训练事项是否相同、整对关系和两侧片段的关系。只有同一事项的样本参与后两个任务 |
| outcome.onnx | 从原始 BGE 权重独立训练，在前三个候选中复核后续进展、解决和取代 |
| continuity.onnx | 基于角色模型继续训练相邻句衔接判断。结合两句与对端原文的相似度、旁事分和长度，在本机选择连续证据 |
| entailment.onnx | 基于 [IDEA-CCNL/Erlangshen-Roberta-110M-NLI](https://huggingface.co/IDEA-CCNL/Erlangshen-Roberta-110M-NLI/tree/864d25be3ce5e90d9193cb49d9fbd52722cdc6b0) 微调。共享冻结的前九层，保留三次训练的事项及关系判断，后两次还学习结合对端原文判断邻句是否应纳入证据。第四个分支独立确认对象是否一致 |

原始 BAAI 权重采用 MIT 许可，保留[上游许可](../docs/FlagEmbedding-LICENSE.txt)。本地训练用 model.safetensors 的 SHA-256 为 `354763b9b1357bc9c44f62c6be2276321081ed2567773608c0d0785b61d5a026`。不需要在用户电脑上安装训练环境或基础大模型。

训练脚本为 [train-relations.py](../scripts/train-relations.py)。使用独立 Python 3.12 环境和脚本头指定的依赖，分别执行以下命令。base 指向上述本地权重、词表、配置和 tokenizer 文件的目录。输出在各自的临时目录，复核后才可更新运行包及指纹。CPU 线程、库版本和动态量化都会影响数值。

```text
python scripts/train-relations.py base scratch/relation
python scripts/train-relations.py base scratch/context --context
python scripts/train-relations.py base scratch/roles --roles
python scripts/train-judgment.py base scratch/judgment scratch/roles/best.pt
python scripts/train-outcome.py base scratch/outcome
python scripts/train-continuity.py base scratch/continuity scratch/roles/best.pt
python scripts/train-entailment.py nli scratch/scope
python scripts/train-identity.py nli scratch/identity scratch/scope/tail.pt
python scripts/merge-entailment.py scratch/identity/identity.onnx scratch/entailment.onnx
```

只读取训练脚本逐项列出的合成数据，不扫描笔记目录。早期题库、semantic、holdout、judgment 和 understanding 已在各轮独立计分结束后转为开发数据。第一版的 context 盲测完成并封存后才加入开发，按原顺序每四题留一题供开发验证，候选与邻句随题分组。通过[基础对照](../tests/fixtures/contrast.txt)、[进展和反例](../tests/fixtures/progress.txt)让同一旧记录分别对应实际完成和部分进展，或确认替换和继续沿用。另有[仅交流看法和观察](../tests/fixtures/observations.txt)。第二版 paired 在独立计分、证据审计及归档后才转入对象核对的开发集。最终独立题库 identity 不参与训练、选择或调参。

进展与选段模型的训练数据有 3,209 个事项对和 975 个选段边界。事项是否相同和条件关系用不同输出，只有标注为相关的训练对参与类别学习。边界任务的输入是对端原文和两句按原序排列的候选，标注来自已发布的主文及旁事范围。处理真实笔记时，这个模型只看到原本就可由本机分析的相邻段。推断不需要题库。

新模型的 nli 目录应放置上述固定版本的 config.json、vocab.txt 和 pytorch_model.bin。源权重 SHA-256 为 `3ee7de12d0dc27d21a3e4a8713e270fa431102c20d74351b876d76f9c8a30b03`。采用 [Apache 2.0 许可](../docs/Apache-2.0.txt)，来源为 IDEA-CCNL 的 Fengshenbang 团队。织页修改了分类头和最后三层参数，导出为按通道量化的本机推断文件，原始权重无需随应用分发。与 BGE 的词表哈希相同。

按每批三对检查，开发验证中的 89 个事项对，浮点模型命中 83 个，分通道缩小范围量化后命中 82 个。21 个边界全部命中，正例只有 1 个。上述为单分支开发验证，无法代表独立盲测的精确率或旁事风险。

[对象核对模型](../scripts/train-identity.py)使用 2,568 对合成片段。在上一阶段检查点基础上，只训练对象一致性。用[成组替换实验](../tests/fixtures/disambiguation.txt)对照同一对象换说法、同一动作换对象，另使用已公开旧题最相似的干扰项。对 paired 按原顺序每四题取一题作为开发验证。在 75 对验证数据上，浮点版命中 72 对，量化版命中 71 对，其中 3 个负例仍误判为同一对象，1 个正例被拒。分类结果可否决词面匹配，不能单独建线。以上成绩不计入独立盲测。

[合并脚本](../scripts/merge-entailment.py)核对[前一版部署权重](../archive/paired-assessment/models/entailment.onnx)指纹并复用完全一致的节点。合并后为 167,343,840 字节，脚本用四种批次和序列长度对照合并前后各分支的分数。将合并文件放入 models 并更新 artifacts.json 中的 SHA-256。第一阶段相邻句评分沿用 [train-passages.cjs](../scripts/train-passages.cjs) 的系数，[passages.cjs](../src/passages.cjs) 将其与本轮边界分合并。两次上下文判断有一项低于 0.15 就阻止合并。缺少共同线索且第一阶段评分低时，需要更强的语义支持。综合分需达到 0.75。

[第四轮存档](../archive/understanding-assessment)保留原判断逻辑及替换的模型。可用 `node scripts/replay-shared.cjs understanding` 核对[上轮错例](../reports/证据选段与未连复盘.md)。该脚本只接受已公开的开发集。

[第一轮源码](../archive/semantic-assessment)、[第二轮源码](../archive/holdout-assessment)和[第三轮源码](../archive/judgment-assessment)保留原有评估入口。基座与原有四份 ONNX 文件的指纹保持不变。开发回放可用 `node scripts/replay-shared.cjs judgment`，结果不能充当新题盲测成绩。
