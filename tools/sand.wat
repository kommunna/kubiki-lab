;; Source for the embedded module in art.js. From the repository root:
;; wat2wasm tools/sand.wat -o sand.wasm
;; base64 < sand.wasm | tr -d '\n'
;; Replace the code string in acceleratedSurface and run node tests/redraw.cjs.
;; All pointer arguments are byte offsets. The JS implementation defines the
;; same integer operations, including wraparound for overlapping grains.
(module
 (import "sand" "memory" (memory 1))
 ;; The calling code clips edge grains separately. Interior stamps are padded
 ;; with zeros to groups of four adjacent pixels, preserving every sample.
 (func (export "stamp") (param $dst i32) (param $stride i32)
       (param $src i32) (param $end i32) (param $width i32)
  (local $limit i32)
  loop $row
   local.get $src
   local.get $width
   i32.add
   local.set $limit
   loop $strip
    local.get $dst
    local.get $dst
    v128.load align=4
    local.get $src
    v128.load align=4
    i32x4.add
    v128.store align=4
    local.get $dst
    i32.const 16
    i32.add
    local.set $dst
    local.get $src
    i32.const 16
    i32.add
    local.tee $src
    local.get $limit
    i32.lt_u
    br_if $strip
   end
   local.get $dst
   local.get $stride
   i32.add
   local.get $width
   i32.sub
   local.set $dst
   local.get $src
   local.get $end
   i32.lt_u
   br_if $row
  end)
 ;; Resolve the packed density and signed tone in place. The color ramp
 ;; starts at 65536, the 16-bit shadow lookup at 0. The next row receives
 ;; the same 16 bits of coverage history as the reference renderer.
 (func (export "shade") (param $p i32) (param $end i32) (param $hist i32)
       (param $stride i32) (param $near i32) (param $look i32) (param $last i32)
  (local $packed i32) (local $amount i32) (local $above i32)
  (local $light i32) (local $color i32)
  loop $pixel
   ;; Interior: four fully covered pixels with a full shadow history.
   ;; Leave the last group to the scalar loop to handle short rows.
   block $mixed
    local.get $p
    i32.const 16
    i32.add
    local.get $end
    i32.ge_u
    br_if $mixed
    local.get $hist
    i64.load align=2
    i64.const -1
    i64.ne
    br_if $mixed
    local.get $p
    v128.load align=4
    i32.const 65535
    i32x4.splat
    v128.and
    i32.const 67
    i32x4.splat
    i32x4.gt_u
    i32x4.all_true
    i32.eqz
    br_if $mixed
    local.get $hist
    local.get $stride
    i32.add
    i64.const -1
    i64.store align=2
    local.get $p
    local.get $p
    i32.load16_s offset=2
    i32.const 2
    i32.shl
    i32.const 196608
    i32.add
    i32.load
    i32.store offset=0
    local.get $p
    local.get $p
    i32.load16_s offset=6
    i32.const 2
    i32.shl
    i32.const 196608
    i32.add
    i32.load
    i32.store offset=4
    local.get $p
    local.get $p
    i32.load16_s offset=10
    i32.const 2
    i32.shl
    i32.const 196608
    i32.add
    i32.load
    i32.store offset=8
    local.get $p
    local.get $p
    i32.load16_s offset=14
    i32.const 2
    i32.shl
    i32.const 196608
    i32.add
    i32.load
    i32.store offset=12
    local.get $hist
    i32.const 8
    i32.add
    local.set $hist
    local.get $p
    i32.const 16
    i32.add
    local.set $p
    br $pixel
   end
   local.get $p
   i32.load
   local.tee $packed
   i32.const 65535
   i32.and
   local.set $amount
   local.get $hist
   local.get $stride
   i32.add
   local.get $hist
   i32.load16_u
   local.tee $above
   i32.const 1
   i32.shl
   local.get $amount
   i32.const 42
   i32.ge_u
   i32.or
   i32.store16
   block $next
    local.get $packed
    local.get $above
    i32.or
    i32.eqz
    br_if $next
    local.get $above
    i32.load8_u
    local.tee $light
    local.get $packed
    i32.const 16
    i32.shr_s
    i32.add
    i32.const 2
    i32.shl
    i32.const 196608
    i32.add
    i32.load
    local.set $color
    block $write
     local.get $amount
     i32.const 68
     i32.ge_u
     br_if $write
     local.get $above
     local.get $near
     i32.and
     if
      local.get $light
      i32.const 24
      i32.le_u
      if
       local.get $p
       local.get $last
       i32.lt_u
       if
        local.get $p
        local.get $look
        i32.add
        i32.load
        i32.const 65535
        i32.and
        i32.const 54
        i32.ge_u
        br_if $write
       else
        local.get $amount
        br_if $write
       end
      end
     end
     local.get $amount
     i32.const 36
     i32.le_u
     if
      i32.const 0
      local.set $color
     else
      local.get $color
      i32.const 16777215
      i32.and
      local.get $amount
      i32.const 36
      i32.sub
      i32.const 27
      i32.shl
      i32.or
      local.set $color
     end
    end
    local.get $p
    local.get $color
    i32.store
   end
   local.get $hist
   i32.const 2
   i32.add
   local.set $hist
   local.get $p
   i32.const 4
   i32.add
   local.tee $p
   local.get $end
   i32.lt_u
   br_if $pixel
  end)
)
