(module
 (import "sand" "memory" (memory 1))
 ;; Exact counterpart of PressFlow's route search. Zero and four hold
 ;; the outlet and chain length. Only JS commits a completed transfer.
 ;; Returns remaining work, -1 if exhausted, or -2 minus the remaining
 ;; work when the source has no exit. Only success writes the result.
 (func (export "route")
  (param $k i32) (param $budget i32) (param $width i32)
  (param $dist i32) (param $owner i32) (param $path i32)
  (param $links i32) (param $cost i32) (param $load i32)
  (result i32)
  (local $z i32) (local $bits i32) (local $len i32)
  (local $dest i32) (local $j i32) (local $best i32) (local $rank i32)
  (local $value i32) (local $better i32)
  (block $success
   (loop $seek
    (local.set $z (i32.shl (local.get $k) (i32.const 2)))
    (br_if $success (i32.eqz (i32.load (i32.add (local.get $owner) (local.get $z)))))
    (local.set $budget (i32.sub (local.get $budget) (i32.const 1)))
    (if (i32.le_s (local.get $budget) (i32.const 0)) (then (return (i32.const -1))))
    (local.set $bits (i32.load8_u (i32.add (local.get $links) (local.get $k))))
    ;; Compare distance plus cost, then traffic. Preserve direction
    ;; order on ties. Use unsigned -1 above every finite priority.
    (local.set $best (i32.const -1))
    (if (i32.and (local.get $bits) (i32.const 1))
     (then
      (local.set $j (i32.add (local.get $k) (i32.const 1)))
      (local.set $value (i32.add
       (i32.load (i32.add (local.get $dist) (i32.shl (local.get $j) (i32.const 2))))
       (i32.load8_u (i32.add (local.get $cost) (local.get $j)))))
      (local.set $rank (select
       (i32.or (i32.shl (local.get $value) (i32.const 8))
        (i32.load8_u (i32.add (local.get $load) (local.get $j))))
       (i32.const -1) (i32.lt_u (local.get $value) (i32.const 16777215))))
      (local.set $better (i32.lt_u (local.get $rank) (local.get $best)))
      (local.set $best (select (local.get $rank) (local.get $best) (local.get $better)))
      (local.set $dest (select (local.get $j) (local.get $dest) (local.get $better)))))
    (if (i32.and (local.get $bits) (i32.const 2))
     (then
      (local.set $j (i32.sub (local.get $k) (i32.const 1)))
      (local.set $value (i32.add
       (i32.load (i32.add (local.get $dist) (i32.shl (local.get $j) (i32.const 2))))
       (i32.load8_u (i32.add (local.get $cost) (local.get $j)))))
      (local.set $rank (select
       (i32.or (i32.shl (local.get $value) (i32.const 8))
        (i32.load8_u (i32.add (local.get $load) (local.get $j))))
       (i32.const -1) (i32.lt_u (local.get $value) (i32.const 16777215))))
      (local.set $better (i32.lt_u (local.get $rank) (local.get $best)))
      (local.set $best (select (local.get $rank) (local.get $best) (local.get $better)))
      (local.set $dest (select (local.get $j) (local.get $dest) (local.get $better)))))
    (if (i32.and (local.get $bits) (i32.const 4))
     (then
      (local.set $j (i32.add (local.get $k) (local.get $width)))
      (local.set $value (i32.add
       (i32.load (i32.add (local.get $dist) (i32.shl (local.get $j) (i32.const 2))))
       (i32.load8_u (i32.add (local.get $cost) (local.get $j)))))
      (local.set $rank (select
       (i32.or (i32.shl (local.get $value) (i32.const 8))
        (i32.load8_u (i32.add (local.get $load) (local.get $j))))
       (i32.const -1) (i32.lt_u (local.get $value) (i32.const 16777215))))
      (local.set $better (i32.lt_u (local.get $rank) (local.get $best)))
      (local.set $best (select (local.get $rank) (local.get $best) (local.get $better)))
      (local.set $dest (select (local.get $j) (local.get $dest) (local.get $better)))))
    (if (i32.and (local.get $bits) (i32.const 8))
     (then
      (local.set $j (i32.sub (local.get $k) (local.get $width)))
      (local.set $value (i32.add
       (i32.load (i32.add (local.get $dist) (i32.shl (local.get $j) (i32.const 2))))
       (i32.load8_u (i32.add (local.get $cost) (local.get $j)))))
      (local.set $rank (select
       (i32.or (i32.shl (local.get $value) (i32.const 8))
        (i32.load8_u (i32.add (local.get $load) (local.get $j))))
       (i32.const -1) (i32.lt_u (local.get $value) (i32.const 16777215))))
      (local.set $better (i32.lt_u (local.get $rank) (local.get $best)))
      (local.set $best (select (local.get $rank) (local.get $best) (local.get $better)))
      (local.set $dest (select (local.get $j) (local.get $dest) (local.get $better)))))
    (local.set $best (select (i32.const 1073741823)
     (i32.shr_u (local.get $best) (i32.const 8))
     (i32.eq (local.get $best) (i32.const -1))))
    (if (i32.ge_u (local.get $best) (i32.load (i32.add (local.get $dist) (local.get $z))))
     (then
      (if (i32.eq (local.get $best) (i32.const 1073741823))
       (then (if (i32.eqz (local.get $len)) (then (return (i32.sub (i32.const -2) (local.get $budget))))))
       (else (local.set $best (i32.add (local.get $best) (i32.const 1)))))
      (i32.store (i32.add (local.get $dist) (local.get $z)) (local.get $best))
      (if (local.get $len)
       (then
        (local.set $len (i32.sub (local.get $len) (i32.const 1)))
        (local.set $k (i32.load (i32.add (local.get $path) (i32.shl (local.get $len) (i32.const 2))))))))
     (else
      (i32.store (i32.add (local.get $path) (i32.shl (local.get $len) (i32.const 2))) (local.get $k))
      (local.set $len (i32.add (local.get $len) (i32.const 1)))
      (local.set $k (local.get $dest))))
    (br $seek)))
  (i32.store (i32.const 0) (local.get $k))
  (i32.store (i32.const 4) (local.get $len))
  (local.get $budget)))
