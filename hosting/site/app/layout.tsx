import type { ReactNode } from "react";
export const metadata={ title:"线索作品展",description:"分享作品，留住创作的来路。",icons:{icon:"/xiansuo.svg"} };
export default function Layout({children}:{children:ReactNode}){
  return <html lang="zh-CN"><head><link rel="stylesheet" href="/site.css"/></head><body>{children}</body></html>
}
