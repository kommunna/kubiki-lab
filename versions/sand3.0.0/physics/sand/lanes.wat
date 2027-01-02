(module
  (import "sand" "memory" (memory 1))
  (func (export "delta")
    (param $n i32)
    (param $x i32)
    (param $y i32)
    (param $u i32)
    (param $v i32)
    (param $px i32)
    (param $py i32)
    (local $i i32)

    ;; Two independent particle positions per instruction. Caller includes
    ;; the sentinel when needed and runs the odd tail in JS.
    (local.set $i (i32.const 1))
    (loop $row
      (v128.store (i32.add (local.get $px) (i32.shl (local.get $i) (i32.const 3))) (f64x2.sub (v128.load (i32.add (local.get $x) (i32.shl (local.get $i) (i32.const 3)))) (v128.load (i32.add (local.get $u) (i32.shl (local.get $i) (i32.const 3))))))
      (v128.store (i32.add (local.get $py) (i32.shl (local.get $i) (i32.const 3))) (f64x2.sub (v128.load (i32.add (local.get $y) (i32.shl (local.get $i) (i32.const 3)))) (v128.load (i32.add (local.get $v) (i32.shl (local.get $i) (i32.const 3))))))
      (br_if $row (i32.le_u (local.tee $i (i32.add (local.get $i) (i32.const 2))) (local.get $n)))
    )
  )
)
