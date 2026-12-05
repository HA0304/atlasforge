import {cloudContext,cloudFailure} from '@/lib/cloud/server';
export async function GET(request:Request){
 let c;
 try{
  c=await cloudContext(request);
  const code=new URL(request.url).searchParams.get('code');
  if(!code)throw new Error('Missing OAuth code');
  const {error}=await c.client.auth.exchangeCodeForSession(code);
  if(error)throw error;
  c.headers.set('location',c.config.origin+'/');
  return new Response(null,{status:303,headers:c.headers});
 }catch(error){return cloudFailure(error,c?.headers);}
}
