// undici-init.js
import { Agent, setGlobalDispatcher } from "undici";
setGlobalDispatcher(new Agent({ maxHeaderSize: 131072 }));
