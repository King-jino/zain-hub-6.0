import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

const source=await readFile(new URL('../lib/guide-knowledge.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {matchGuideTopics,normalizeGuideText}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
assert.equal(normalizeGuideText('أكاديميّة'), 'اكاديميه');
assert.equal(matchGuideTopics('كيف أجمع نقاط؟')[0].path,'/earnings');
assert.equal(matchGuideTopics('تعديل بروفايل')[0].path,'/profile');
assert.equal(matchGuideTopics('الواجبات')[0].path,'/academy');
assert.equal(matchGuideTopics('عجلة الحظ')[0].path,'/arcade');
assert.equal(matchGuideTopics('اسم غير موجود').length,0);
const db=new PGlite();
try{
 await db.exec("create schema storage; create table storage.buckets(id text primary key,file_size_limit bigint,allowed_mime_types text[]); insert into storage.buckets values ('ui-sounds',1048576,array['audio/mpeg']),('chat',3145728,array['image/png']);");
 await db.exec(await readFile(new URL('../supabase/migrations/0038_guide_voice_90.sql',import.meta.url),'utf8'));
 const {rows}=await db.query('select * from storage.buckets order by id');
 assert.equal(Number(rows[1].file_size_limit),10485760);
 assert.ok(rows[0].allowed_mime_types.includes('image/png'));
 assert.ok(rows[0].allowed_mime_types.includes('audio/wav'));
 await db.exec(await readFile(new URL('../supabase/migrations/0038_guide_voice_90.sql',import.meta.url),'utf8'));
 console.log('Guide matching and audio storage migration passed.');
}finally{await db.close();}
