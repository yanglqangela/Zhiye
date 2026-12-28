import { getChatGPTUser,chatGPTSignInPath,chatGPTSignOutPath } from "../chatgpt-auth";
import { connect } from "../../pages.mjs";
export const dynamic="force-dynamic";
export async function GET(){
  return connect(await getChatGPTUser(),chatGPTSignInPath("/connect"),chatGPTSignOutPath("/connect"));
}
