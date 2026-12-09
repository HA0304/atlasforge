// Deterministic public rectangles; no customer data or production credentials.
export function polygons(count) {
 const columns=Math.ceil(Math.sqrt(count));
 return Array.from({length:count},(_,i)=>{
  const x=10+(i%columns)*12,y=10+Math.floor(i/columns)*12;
  return {kind:'polygon',id:`fixture-${i}`,name:`Region ${i}`,fill:'#b7d8d3',stroke:'#26756b',points:[{x,y},{x:x+8,y},{x:x+8,y:y+8},{x,y:y+8}]};
 });
}
export function geojson(count) {
 const columns=Math.ceil(Math.sqrt(count)),dx=20/columns,dy=15/columns;
 return {type:'FeatureCollection',features:Array.from({length:count},(_,i)=>{
  const x=-10+(i%columns)*dx,y=35+Math.floor(i/columns)*dy;
  return {type:'Feature',id:`fixture-${i}`,properties:{category:i%3===0?'park':'district',score:i%100},geometry:{type:'Polygon',coordinates:[[[x,y],[x+dx*.7,y],[x+dx*.7,y+dy*.7],[x,y+dy*.7],[x,y]]]}};
 })};
}
