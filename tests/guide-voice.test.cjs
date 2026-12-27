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
 const {playGuideVoice,playLevelVoice,stopGuideVoice}=mod.exports;
 const welcome=playGuideVoice('welcome',1,'welcome');
 const guide=playGuideVoice('guide',1,'guide');
 assert.equal(await welcome,'stopped');assert.equal(instances[0].paused,true);
 stopGuideVoice('welcome');assert.equal(instances[1].paused,false);
 instances[1].end();assert.equal(await guide,'ended');
 const intro=playGuideVoice('intro',1,'welcome');
 const level=playLevelVoice('level',1);
 assert.equal(instances.length,3);
 instances[2].end();assert.equal(await intro,'ended');
 await Promise.resolve();assert.equal(instances[3].url,'level');
 const next=playGuideVoice('guide',1,'guide');
 assert.equal(await level,'stopped');assert.equal(instances[3].paused,true);
 instances[4].end();assert.equal(await next,'ended');
 const pendingIntro=playGuideVoice('intro',1,'welcome');
 const cancelled=playLevelVoice('level',1);
 stopGuideVoice('level');instances[5].end();await pendingIntro;
 assert.equal(await cancelled,'stopped');
 const styleJs=ts.transpileModule(fs.readFileSync('lib/level-style.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const style={exports:{}};new Function('module','exports',styleJs)(style,style.exports);
 const tier=style.exports.levelSoundTier;
 for(const [previous,current,expected] of [[1,2,null],[8,9,null],[9,10,1],[10,11,null],[14,15,2],[19,20,3],[9,16,2],[99,100,19],[100,101,null]])assert.equal(tier(previous,current),expected);
 console.log('Guide audio coordination tests passed.');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
