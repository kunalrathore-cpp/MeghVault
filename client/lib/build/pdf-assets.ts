import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { readFile, readdir } from "node:fs/promises";
import type { Plugin } from "vite";
/** Self-host PDF support files, versioned alongside the lazy worker. No external CDN. */
export function pdfAssets(): Plugin {
  const require=createRequire(import.meta.url);
  const packagePath=require.resolve("pdfjs-dist/package.json"), root=dirname(packagePath);
  const files: Array<{path:string;name:string}>=[];
  return {
    name:"pdf-preview-assets",
    async configResolved(){
      const {version}=JSON.parse(await readFile(packagePath,"utf8")) as {version:string};
      for(const dir of ["cmaps","standard_fonts"]){
        for(const name of await readdir(join(root,dir)))files.push({path:join(root,dir,name),name:`assets/pdfjs/${version}/${dir}/${name}`});
      }
    },
    configureServer(server){
      server.middlewares.use((req,res,next)=>{
        const path=new URL(req.url||"/","http://localhost").pathname.slice(1);
        const file=files.find(file=>file.name===path);
        if(!file)return next();
        void readFile(file.path).then(data=>{res.setHeader("Content-Type","application/octet-stream");res.end(data);}).catch(next);
      });
    },
    async generateBundle(){
      for(const file of files)this.emitFile({type:"asset",fileName:file.name,source:await readFile(file.path)});
    },
  };
}
