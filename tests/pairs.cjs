"use strict";
const assert=require("node:assert/strict");
const D=require("../src/discovery.cjs");
const B=process.argv.includes("--compare")?require("../releases/B10/Atelier/discovery.cjs"):null;
for(const [roof,tail,expected] of [
 [false,"",true],[false,"老会员仍按报名时间安排座次。",false],
 [false,"老会员仍按报名时间安排餐位。",true],
 [true,"第二天房顶开始滴水。",false],[true,"第二天屋顶又滴水。",false],
 [true,"第二天门锁失效。",true],[true,"第二天房顶不再滴水。",true]
]){
 const a={id:"new",text:(roof?"青禾仓库屋顶漏水已修复，复测正常，母亲血糖检测结果正常，":"蓝藤茶会本季只按抽签结果排座次。")+tail};
 const b={id:"old",text:roof?"青禾仓库屋顶漏水导致地面积水。":"蓝藤茶会的座次一直按报名时间安排。"};
 const object=roof?"青禾仓库":"蓝藤茶会", issue=roof?"屋顶漏水":"座次";
 for(const engine of [B,D].filter(Boolean)){
 const [job]=engine.experiment({existing:[b],incoming:[a]})[0].requests;
 assert(job,tail);
 assert(!job.left.text.includes("血糖"));
 const side=(src,role,state,exit="")=>({quote:src.text,offset:0,time:"",scope:"",object,issue,role,state,exit});
 const r=engine.checkPair(job,{ref:job.ref,object,issue,reason:roof?"屋顶漏水复测正常":"茶会座次改为抽签",relation:roof?"solves":"replaces",direction:"left_to_right",
 left:roof?side(job.left,"verified","复测正常"):side(job.left,"replacement","本季只按抽签结果排座次","只按抽签结果排座次"),
 right:roof?side(job.right,"problem","导致地面积水"):side(job.right,"active","一直按报名时间安排")},a,b);
 console.log(engine===B?"B10":"candidate",tail,r.accepted,r.why||"");
 if(engine===D){assert.equal(r.accepted,expected);if(!expected)assert.match(r.why,/旧方案退出|后续结果/);}
 }
}

