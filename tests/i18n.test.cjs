const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const cache=new Map();
function load(file){
 const full=path.resolve(file.endsWith('.ts')?file:file+'.ts');
 if(cache.has(full))return cache.get(full).exports;
 const mod={exports:{}};cache.set(full,mod);
 const js=ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const localRequire=id=>id.startsWith('.')?load(path.resolve(path.dirname(full),id)):require(id);
 new Function('require','module','exports',js)(localRequire,mod,mod.exports);
 return mod.exports;
}
const {translate}=load('lib/i18n.ts');
const {guideEnglish}=load('lib/guide-english.ts');
const {matchGuideTopics}=load('lib/guide-knowledge.ts');
for(const [ar,en] of [['الرئيسية','Home'],['الأكاديمية','Academy'],['الدردشة','Chat'],['المتجر','Store'],['حفظ','Save'],['البريد الإلكتروني','Email'],['إعدادات البروفايل','Profile settings']]){
 assert.equal(translate(ar,'en'),en);
 assert.equal(translate(ar,'ar'),ar);
}
assert.equal(translate('Member-written text','en'),'Member-written text');
assert.equal(matchGuideTopics('how to earn points')[0].path,'/earnings');
assert.equal(matchGuideTopics('academy')[0].path,'/academy');
assert.ok(guideEnglish['/intro'][0].includes('guide'));
console.log('Localization tests passed.');
