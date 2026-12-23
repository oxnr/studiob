import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import './render-menu.mjs';

const output = resolve('dist');
await rm(output, {recursive:true,force:true});
await mkdir(output,{recursive:true});
for (const name of ['index.html','speisekarte.html','impressum.html','datenschutz.html','legal.css','termine.html','termine-demo.html','tisch.html','tisch.css','tisch.js','tisch-config.js','reply.html','reply.css','reply.js','reservation-reply.js','menu.css','menu.js','redesign.css','app.js','translations.js','opening-hours.js','formsubmit-service.js','site-config.js','assets']) {
  await cp(resolve(name),resolve(output,name),{recursive:true});
}
console.log(`Static site prepared: ${output}`);
