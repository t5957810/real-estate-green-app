// 型別化 RPC client。型別直接來自 server/src/actions.ts，不需
// codegen。createActionClient（@hatch/space-sdk/client）回傳
// 型別化 proxy，呼叫伺服器 actions 並回傳型別化結果。
//
// `import type { Actions }` 只是型別，client bundle 不會帶進任何
// 伺服器 runtime。verbatimModuleSyntax 下拿掉 type 會編譯錯誤。

import { createActionClient } from "@hatch/space-sdk/client";
import type { Actions } from "../../server/src/actions";

export const api = createActionClient<typeof Actions>();

// 方便取用回傳型別，例如：
//   type Project = ApiResponse<typeof api, "getHome">["projects"][number];
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
