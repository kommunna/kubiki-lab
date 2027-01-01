// Game collision layers (balloons, jelly contents, temporarily masked tools).
export function canPair(b,i,j){
  if(b.group[i]&&b.group[i]===b.group[j])return b.group[i]>0;
  return !!((b.mask[i]&b.category[j])&&(b.mask[j]&b.category[i]));
}
