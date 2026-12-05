import { cloudContext, cloudFailure, json, requireMutation, requireOrigin } from '@/lib/cloud/server';
export async function GET(request:Request){
 try{
  const c=await cloudContext(request);
  return json(c,{configured:true,user:c.user?{id:c.user.id,label:c.user.user_metadata?.user_name??'GitHub user'}:null,csrfToken:c.csrfToken});
 }catch(error){return cloudFailure(error);}
}
export async function POST(request:Request){
 let c;
 try{
  c=await cloudContext(request);requireOrigin(request,c.config.origin);
  const {data,error}=await c.client.auth.signInWithOAuth({provider:'github',options:{redirectTo:c.config.origin+'/auth/callback',skipBrowserRedirect:true}});
  if(error||!data.url)throw error??new Error('Missing OAuth URL');
  return json(c,{url:data.url});
 }catch(error){return cloudFailure(error,c?.headers);}
}
export async function DELETE(request:Request){
 let c;
 try{c=await cloudContext(request);requireMutation(request,c);const {error}=await c.client.auth.signOut({scope:'local'});if(error)throw error;return json(c,{signedOut:true});}
 catch(error){return cloudFailure(error,c?.headers);}
}
