const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
const instances=[];
global.Audio=class {
 constructor(url){this.url=url;this.paused=true;this.events={};instances.push(this);}
 addEventListener(name,fn){this.events[name]=fn;}
 removeEventListener(name){delete this.events[name];}
 play(){this.paused=false;return Promise.resolve();}
 pause(){this.paused=true;}
 end(){this.events.ended?.();}
};
const js=ts.transpileModule(fs.readFileSync('lib/guide-voice.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const mod={exports:{}};new Function('module','exports',js)(mod,mod.exports);
async function test(){
 const {playGuideVoice,stopGuideVoice}=mod.exports;
 const welcome=playGuideVoice('welcome',1,'welcome');
 const guide=playGuideVoice('guide',1,'guide');
 assert.equal(await welcome,'stopped');assert.equal(instances[0].paused,true);
 stopGuideVoice('welcome');assert.equal(instances[1].paused,false);
 instances[1].end();assert.equal(await guide,'ended');
 console.log('Guide audio coordination tests passed.');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
