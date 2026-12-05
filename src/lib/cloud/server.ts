// Server-only transport: never import this module from a client component.
import {createServerClient,parseCookieHeader,serializeCookieHeader} from '@supabase/ssr';
import {createHmac,timingSafeEqual} from 'node:crypto';

export class CloudError extends Error {
 constructor(readonly status:number,readonly code:string,message:string,readonly details:Record<string,unknown>={}){super(message);}
}
export function configuration(){
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY,secret=process.env.ASSET_VERIFICATION_SECRET,origin=process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_URL?'https://'+process.env.VERCEL_URL:process.env.APP_ORIGIN;
 if(!url||!key||!secret||secret.length<32||!origin)throw new CloudError(503,'CLOUD_UNAVAILABLE','Cloud storage is not configured. Local editing and JSON export remain available.');
 const parsed=new URL(origin);
 if(parsed.protocol!=='https:'&&parsed.hostname!=='localhost'&&parsed.hostname!=='127.0.0.1')throw new CloudError(503,'CLOUD_UNAVAILABLE','APP_ORIGIN must use HTTPS.');
 return {url,key,secret,origin:parsed.origin};
}
export function requireOrigin(request:Request,origin:string){
 if(request.headers.get('origin')!==origin)throw new CloudError(403,'CSRF_REJECTED','Request origin is not allowed.');
}
export function equalToken(a:string,b:string):boolean{
 const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);
}
export async function cloudContext(request:Request){
 const config=configuration();const headers=new Headers({'cache-control':'private, no-store'});
 const client=createServerClient(config.url,config.key,{
  cookieOptions:{httpOnly:true,secure:config.origin.startsWith('https://'),sameSite:'lax',path:'/'},
  cookies:{getAll:()=>parseCookieHeader(request.headers.get('cookie')??'').map(c=>({name:c.name,value:c.value??''})),
   setAll:(values,cacheHeaders)=>{for(const {name,value,options}of values)headers.append('set-cookie',serializeCookieHeader(name,value,options));if(cacheHeaders)for(const [k,v]of Object.entries(cacheHeaders))headers.set(k,v);}},
 });
 const {data,error}=await client.auth.getUser();
 const user=error?null:data.user;
 // Only use the session after getUser has validated its token with Auth.
 const session=user?(await client.auth.getSession()).data.session:null;
 let sessionId='';
 if(session){try{sessionId=JSON.parse(Buffer.from(session.access_token.split('.')[1],'base64url').toString()).session_id??'';}catch{/* Reject an incomplete session below. */}}
 const csrfToken=user&&sessionId?createHmac('sha256',config.secret).update('csrf:'+user.id+':'+sessionId).digest('hex'):null;
 return {client,user,csrfToken,headers,config};
}
export type CloudContext=Awaited<ReturnType<typeof cloudContext>>;
export function requireUser(context:CloudContext){
 if(!context.user||!context.csrfToken)throw new CloudError(401,'UNAUTHENTICATED','Sign in to access private cloud maps.');
 return context.user;
}
export function requireMutation(request:Request,context:CloudContext){
 requireUser(context);requireOrigin(request,context.config.origin);
 if(!equalToken(request.headers.get('x-csrf-token')??'',context.csrfToken!))throw new CloudError(403,'CSRF_REJECTED','Session token mismatch. Refresh cloud status before retrying.');
}
export async function boundedBody(request:Pick<Request,'body'>,limit:number):Promise<Uint8Array>{
 const chunks:Uint8Array[]=[];let size=0;
 const reader=request.body?.getReader();if(!reader)return new Uint8Array();
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new CloudError(413,'PAYLOAD_LIMIT','Request exceeds byte limit.');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
}
export function json(context:CloudContext,data:unknown,status=200){return Response.json(data,{status,headers:context.headers});}
export function cloudFailure(error:unknown,headers?:Headers):Response{
 if(error instanceof CloudError)return Response.json({error:{code:error.code,message:error.message,...error.details}},{status:error.status,headers:headers??{'cache-control':'private, no-store'}});
 return Response.json({error:{code:'CLOUD_FAILURE',message:'Cloud request failed. Your local document is unchanged.'}},{status:503,headers:headers??{'cache-control':'private, no-store'}});
}
export function dbError(error:{message:string;details?:string;code?:string}|null){
 if(!error)return;
 const code=error.message;
 let details:Record<string,unknown>={};try{details=JSON.parse(error.details??'{}');}catch{/* no provider detail leakage */}
 const status=code==='NOT_FOUND'?404:code.includes('CONFLICT')?409:code==='UNAUTHENTICATED'?401:['VERIFIER_UNAVAILABLE','AI_DISABLED','AI_MODEL_MISMATCH'].includes(code)?503:['AI_RATE_LIMIT','AI_BUDGET_LIMIT'].includes(code)?429:422;
 throw new CloudError(status,code,/^[A-Z_]+$/.test(code)?code.replaceAll('_',' '):'Database rejected the request.',
  { ...(typeof details.currentVersion==='string'?{currentVersion:details.currentVersion}:{}),...(typeof details.currentHeadRevisionId==='string'||details.currentHeadRevisionId===null?{currentHeadRevisionId:details.currentHeadRevisionId}:{}) });
}
