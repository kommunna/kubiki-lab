import {Columns} from '../core/store.js';
const U=Uint32Array,F=Float64Array;

// Dynamic binary AABB hierarchy. Node zero is the null reference.
// Internal nodes own no body data. Leaf padding only amortizes reinsertion.
export class Tree extends Columns {
  constructor(){
    super({l:F,h:F,t:F,d:F,left:U,right:U,parent:U,height:U,key:U});
    this.clear();
  }
  clear(){this.root=this.free=0;this.next=1}
  take(){
    const n=this.free||this.next;
    if(this.free)this.free=this.parent[n];else{this.reserve(n+1);this.next++}
    this.left[n]=this.right[n]=this.parent[n]=this.height[n]=this.key[n]=0;
    return n;
  }
  release(n){this.parent[n]=this.free;this.free=n}
  fit(n){
    const a=this.left[n],b=this.right[n];
    this.l[n]=Math.min(this.l[a],this.l[b]);this.h[n]=Math.max(this.h[a],this.h[b]);
    this.t[n]=Math.min(this.t[a],this.t[b]);this.d[n]=Math.max(this.d[a],this.d[b]);
    this.height[n]=1+Math.max(this.height[a],this.height[b]);
  }
  // Perimeter growth plus a bias towards compact subtrees on equal growth.
  cost(n,b){
    return Math.max(this.h[n],this.h[b])-Math.min(this.l[n],this.l[b])+
      Math.max(this.d[n],this.d[b])-Math.min(this.t[n],this.t[b])-
      .8*(this.h[n]-this.l[n]+this.d[n]-this.t[n]);
  }
  link(old,n){
    const p=this.parent[old];this.parent[n]=p;
    if(!p)this.root=n;
    else if(this.left[p]===old)this.left[p]=n;else this.right[p]=n;
  }
  repair(n){
    while(n){
      const a=this.left[n],b=this.right[n],balance=this.height[a]-this.height[b];
      if(Math.abs(balance)>1){
        const high=balance>0?a:b;
        const x=this.left[high],y=this.right[high];
        const move=this.height[x]<this.height[y]?x:y;
        this.link(n,high);
        if(high===a)this.left[n]=move;else this.right[n]=move;
        this.parent[move]=n;
        if(move===x)this.left[high]=n;else this.right[high]=n;
        this.parent[n]=high;this.fit(n);n=high;
      }
      this.fit(n);n=this.parent[n];
    }
  }
  drop(n){
    const p=this.parent[n];
    if(!p)this.root=0;
    else{
      const sibling=this.left[p]===n?this.right[p]:this.left[p];
      this.link(p,sibling);this.repair(this.parent[sibling]);this.release(p);
    }
    this.release(n);
  }
  update(n,k,q){
    const l=q.l[k],h=q.h[k],t=q.t[k],d=q.d[k];
    if(n){
      if(this.l[n]<=l&&this.h[n]>=h&&this.t[n]<=t&&this.d[n]>=d&&
         this.h[n]-this.l[n]<h-l+10&&this.d[n]-this.t[n]<d-t+10)return n;
      this.drop(n);
    }
    n=this.take();this.key[n]=k;
    this.l[n]=l-2;this.h[n]=h+2;this.t[n]=t-2;this.d[n]=d+2;
    if(!this.root){this.root=n;return n}
    let s=this.root;
    while(this.left[s]){
      const a=this.left[s],b=this.right[s];
      s=this.cost(a,n)<this.cost(b,n)?a:b;
    }
    const p=this.take();this.link(s,p);
    this.left[p]=s;this.right[p]=n;this.parent[s]=this.parent[n]=p;
    this.repair(p);return n;
  }
  // Iterative stackless traversal using parent links. Each pair is tested
  // once, regardless of spatial order or post-deletion slot reuse.
  query(k,q,pairs){
    const l=q.l[k],h=q.h[k],t=q.t[k],d=q.d[k];
    let n=this.root,visits=0;
    const left=this.left,right=this.right,parent=this.parent;
    while(n){
      visits++;
      if(this.h[n]>=l&&this.l[n]<=h&&this.d[n]>=t&&this.t[n]<=d){
        if(left[n]){n=left[n];continue}
        pairs.test(k,this.key[n],q);
      }
      let p=parent[n];
      while(p&&right[p]===n){n=p;p=parent[n]}
      n=p?right[p]:0;
    }
    pairs.nodes+=visits;
  }
}
