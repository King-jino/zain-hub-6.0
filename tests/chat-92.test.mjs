import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
async function load(file){
 const source=await readFile(new URL(file,import.meta.url),'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
}
const {sameChatGroup}=await load('../lib/chat-groups.ts');
const {levelTier}=await load('../lib/level-style.ts');
const a={user_id:'a',created_at:'2026-12-25T12:00:00',deleted:false};
assert.equal(sameChatGroup(a,{...a,created_at:'2026-12-25T12:01:00'}),true);
assert.equal(sameChatGroup(a,{...a,user_id:'b'}),false);
assert.equal(sameChatGroup(a,{...a,created_at:'2026-12-26T12:00:00'}),false);
assert.equal(sameChatGroup(a,{...a,deleted:true}),false);
assert.equal(sameChatGroup(undefined,a),false);
assert.equal(levelTier(1),0);assert.equal(levelTier(5),0);assert.equal(levelTier(6),1);
assert.equal(levelTier(50),9);assert.equal(levelTier(100),19);
console.log('Chat grouping and level tiers passed.');
