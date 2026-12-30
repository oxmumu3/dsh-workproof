import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import ToolRuntime from '@deepseek-ai/dsh-tools';
const require=createRequire(import.meta.url);
const version=require('@deepseek-ai/dsh-tools/package.json').version;
const modern=['0.3.0-rc.4','0.3.0-rc.5','0.4.0-rc.1','0.4.0-rc.2','0.4.1-alpha.1'].includes(version);
export const sessionDependencies=modern?['sessions','sessionData']:['sessions'];
const batch=modern||version==='0.2.2-rc.1';
assert.ok(modern||['0.2.0-rc.2','0.2.1-rc.3','0.2.1-rc.4','0.2.1-rc.5','0.2.2-rc.1'].includes(version),'Unreviewed tool runtime');
export async function mountToolRuntime(ctx){
 await ctx.plugin(ToolRuntime,batch?{}:{mode:'native'});
 if(modern)await ctx.plugin(await import('@deepseek-ai/dsh-tool-registry-native'));
 else if(batch)await ctx.plugin(await import('@deepseek-ai/dsh-tool-executor-native'));
}
export async function executeTool(ctx,input){
 if(!batch)return ctx.tools.execute(input);
 const {callId,name,arguments:args,agent,signal}=input;
 const outcome=await ctx.tools.execute({calls:[{type:'tool-call',id:callId,name,arguments:JSON.stringify(args)}],agent,signal});
 assert.equal(outcome.results.length,1);assert.equal(outcome.results[0].callId,callId);
 return outcome.results[0].result;
}

export async function mountSessions(ctx,root){
 if(!modern)return ctx.plugin((await import('@deepseek-ai/dsh-session')).default);
 await ctx.plugin(await import('@deepseek-ai/dsh-session-persistence-jsonl'),{root});
 await ctx.plugin((await import('@deepseek-ai/dsh-session-data-persisted')).default);
 await ctx.plugin((await import('@deepseek-ai/dsh-session-store')).default);
 await ctx.plugin((await import('@deepseek-ai/dsh-session-projection')).default);
}
export async function openSession(ctx,id,cwd) {
 if(!modern)return ctx.sessions.create(id,{meta:{cwd}});
 let data,mode='create';
 try {data=await ctx.sessionData.create(id,{cwd})}
 catch(error){
  if(error.name!=='SessionAlreadyExistsError')throw error;
  mode='restore';
  data=await ctx.sessionData.open(id,{mode:'write'});
 }
 const session=ctx.sessions.prepare(data,{mode});
 assert.equal(session.id,id);
 await data.flush();
 const detach=ctx.sessions.enter(session);
 ctx.effect(()=>()=>{detach();return data.close()});
 ctx.sessions.announce(session);
 return session;
}
export const toolDefinitions=(ctx,owner)=>modern?ctx.tools.getAll(owner):ctx.tools.schemas(owner);
