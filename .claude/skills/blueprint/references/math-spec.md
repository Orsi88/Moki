# Math graph block

A ```` ```math ```` block is a Cartesian plane written as JSON. Moki draws it in the document, the chat and the PDF, opens it in its plane editor, and computes the mathematics of each object: the equation of a line or circle, lengths, areas, perimeters.

```text
```math
{"view":{"x":[-6,6],"y":[-4,4],"grid":true,"axes":true},
 "objects":[
  {"id":"A","type":"point","x":1,"y":3},
  {"id":"B","type":"point","x":-1,"y":-1},
  {"id":"r","type":"line","through":["A","B"]},
  {"id":"f","type":"function","expr":"x^2 - 3"}
 ]}
```
```

## View

| Field | Meaning | Default |
|---|---|---|
| `x`, `y` | The visible ranges, `[from, to]` | `[-10, 10]`, `[-6, 6]` |
| `grid`, `axes` | Show the grid, the axes with their numbers | `true` |
| `formulas` | Show the formula of each visible function, line, segment, circle and polygon (area) under the graph, in the document and in the PDF | off |

Both axes use one scale, so a circle stays round: the shorter range grows to fill the picture. The picture takes the whole width of the document and a height in proportion: the y range over the x range (between 0.45 and 0.9), 0.75 for a 3D graph; choose the ranges for the shape you want. A `height=` on the fence line is ignored.

## Objects

Each object has an `id` (a letter, then letters, digits, `_` or `'`), unique in the block. A line, segment, circle or polygon names points **listed before it**; moving a point moves what is built on it.

| `type` | Fields |
|---|---|
| `point` | `x`, `y` |
| `segment` | `from`, `to` (points) |
| `line` | `through`: two points |
| `circle` | `center` (point) and `radius` (number), or `through` (a point on it) |
| `polygon` | `points`: 3 to 50 points |
| `function` | `expr`: y as an expression of `x` |
| `text` | `x`, `y`, `text` |

Optional on every object: `color` (`#rrggbb`), `label` (shown instead of the id), `dash` (`true`), `hidden` (`true`).

## Expressions

`+ - * / ^`, a leading minus, implicit products (`2x`, `3sin(x)`, `x(x+1)`), `|x|`, the functions `sin cos tan asin acos atan sqrt abs ln log exp floor ceil` (also `sen tg raiz arcsen arctg`), and `pi`, `e`. `-x^2` is `-(x^2)`; `2^3^2` is `2^(3^2)`. Expressions are read, never executed.

## 3D graphs

The same block draws space when its view has `"3d": true`:

```text
{"view":{"3d":true,"x":[-3,3],"y":[-3,3],"z":[-3,3],"camera":{"turn":-35,"tilt":25,"zoom":1},"formulas":true},
 "objects":[
  {"id":"s","type":"surface","expr":"x^2/3 - y^2/3"},
  {"id":"A","type":"point3","x":1,"y":2,"z":1},
  {"id":"B","type":"point3","x":-1,"y":0,"z":2},
  {"id":"v","type":"vector3","from":"A","to":"B"},
  {"id":"p","type":"plane","expr":"z = -2"},
  {"id":"h","type":"curve3","x":"2cos(t)","y":"2sin(t)","z":"t/4 - 1","t":[0,12]}
 ]}
```

| Type | Fields | Shows |
|---|---|---|
| `point3` | `x`, `y`, `z` | A point with its name |
| `segment3`, `vector3` | `from`, `to` (points listed before) | A segment, or an arrow |
| `line3` | `through`: two points | The line, cut by the box |
| `plane` | `expr` (`"2x + y - z = 4"`), or `a`, `b`, `c`, `d`, or `through`: three points | The plane, cut by the box |
| `surface` | `expr` in `x` and `y` | z = f(x, y) as a mesh coloured by height; where it leaves the box or does not exist, a hole |
| `curve3` | `x`, `y`, `z` in `t`, and `t`: `[from, to]` | A curve in space |

`camera.turn` turns around z, `camera.tilt` raises the viewer (−90 to 90), `camera.zoom` (0.2 to 5). The view is orthographic: one unit has the same length on the three axes, so set the ranges to what must be seen. The editor turns the graph by dragging, and saving keeps the camera.

## Rules

- Write only what the content states; never add a point, curve or number that is not in the source.
- Do not write the equations or measures in the text unless the source gives them: Moki computes them from the block.
- `npm run doc-check -- <file.md>` reports a block that cannot be read (error) and each object Moki skips (warning).
