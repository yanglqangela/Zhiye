"use strict";
const assert=require("node:assert/strict");
const E=require("../src/event-window.cjs");
const terms=s=>new Set([...s.replace(/房顶|屋面/g,"屋顶").matchAll(/(?=(..))/gu)].map(m=>m[1]));
const overlap=(a,b)=>[...terms(a)].filter(x=>terms(b).has(x));
const old="蓝藤茶会的座次一直按报名时间安排。", change="蓝藤茶会本季只按抽签结果排座次。";
const prev={quote:old,offset:0,state:"一直按报名时间安排",issue:"座次",object:"蓝藤茶会",role:"active"};
for(const [suffix,want] of [["",true],["老会员仍按报名时间安排座次。",false],["老会员仍按报名时间安排餐位。",true],["报名时间仍记在名册上，不再决定座次。老会员仍按报名时间安排座次。",false]]){
 const x=change+suffix;
 const e={...prev,quote:x,state:"本季只按抽签结果排座次",exit:"只按抽签结果排座次",role:"replacement"};
 assert.equal(E.transition(x,old,e,prev,change,overlap),want,suffix||"all");
}
const text="青禾仓库屋顶漏水已修复，复测正常";
for(const role of ["current","question"])for(const [end,want] of [["第二天房顶开始滴水",true],["第二天屋顶又滴水",true],["第二天门锁失效",false],["第二天房顶不再滴水",false],["第二天屋顶开始淋水复测",false],["第二天房顶没有开始滴水",false],["第二天房顶是否开始滴水？",false]]){
 assert.equal(E.adjacent({text:text+"，母亲血糖检测结果正常，"+end+"。"},{text,start:0},overlap,role),want,role+end);
}
console.log("18 checks passed");


