export async function GET() {
 return Response.json({status:'ok',release:'beta',capabilities:{localEditor:true,
  cloudConfigured:!!(process.env.APP_ORIGIN&&process.env.SUPABASE_URL&&process.env.SUPABASE_PUBLISHABLE_KEY&&process.env.ASSET_VERIFICATION_SECRET),
  aiConfigured:!!(process.env.MAP_SPEC_PROVIDER_URL&&process.env.MAP_SPEC_PROVIDER_KEY&&process.env.MAP_SPEC_PROVIDER_MODEL)}},
  {headers:{'cache-control':'no-store'}});
}
