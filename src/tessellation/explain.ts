// The algorithm behind each kind of scene, as the caption shows it on
// demand. It is the shader in shaders.ts with the drawing detail left out.

export const planeCode = (corners: readonly number[], steps: number): string =>
	`// three mirrors bound a triangle with corners
// pi/${corners[0]}, pi/${corners[1]}, pi/${corners[2]}. for every pixel:

point = motion * lift(pixel)       // onto the plane, or the
                                   // hyperboloid x2 + y2 - w2 = -1
repeat
  for each mirror m
    if dot(m, point) < 0           // behind this mirror
      point -= 2 * dot(m, point) * m
      flips += 1
until no mirror moved it           // now inside the one triangle

// three lines run from the generating point square onto
// the mirrors; they cut the triangle into three faces
side = dot(spokes, point)
face = side.x < 0 && side.y < 0  ? 0
     : side.x >= 0 && side.z < 0 ? 1 : 2
colour = palette[face]

// sound: a tile's note is the number of mirrors between
// it and the middle of the picture
pitch = 55 * 2 ^ (mirrors / ${steps})`;

export const spaceCode = (symbol: readonly number[]): string =>
	`// four mirrors bound a tetrahedron; {${symbol.join(",")}} is what
// they make of one of its edges. for every pixel:

eye = camera
ray = direction of this pixel
repeat up to 120 strides
  // mirror the eye and the ray back into the tetrahedron,
  // so one edge stands for every edge there is
  for each mirror n
    if form(eye, n) < 0
      eye -= 2 * form(eye, n) * n
      ray -= 2 * form(ray, n) * n

  a = form(eye, n2)
  b = form(eye, n3)                // the edge is where n2, n3 meet
  toEdge = asinh(sqrt((a*a + b*b + 2*a*b*cos(pi/${symbol[2]}))
                      / sin(pi/${symbol[2]})^2))
  reach = melted(toEdge - radius, toBall)  // a rounded min
  if reach < tiny
    shade the point struck and stop

  // walk that far along the straight line of the space
  eye, ray = cosh(reach) * eye + sinh(reach) * ray,
             sinh(reach) * eye + cosh(reach) * ray

// form(u, v) = u.x*v.x + u.y*v.y + u.z*v.z - u.w*v.w`;

export const tetrahedraCode = (): string =>
	`// Delaunay's rule in space. for every four points:

ball = the one ball that passes through all four
if no other point lies inside the ball
  the four make a tetrahedron; draw its six edges

// the glass ball on the screen is the empty ball of the
// tetrahedron lit just now. move a point into it and that
// tetrahedron is gone.

// trying every four takes n^4 tries; real programs add one
// point at a time and repair only the tetrahedra it breaks

// sound: a point's note is the number of edges meeting at it`;

export const octreeCode = (): string =>
	`// any four points make a tetrahedron, but eight points
// almost never make a cube. so the cubes cannot join the
// points; they can only close in on them.

cut(cube)
  if cube holds more points than it may, and is not too small
    for each of its eight half-size cubes
      cut(that cube)
  otherwise
    draw cube

cut(the whole box)

// for every pixel a ray walks through the box; at each step
// it runs the same test from the top down to find the cube
// it is in, then walks to that cube's bars or its far wall

// sound: a point's note is which of the eight pieces of its
// parent its cube is`;

export const cellsCode = (): string =>
	`// the other side of Delaunay: two points are joined by an
// edge there exactly when their cells here share a wall.
// for every place in the box:

for each point
  gap = (|dx|^p + |dy|^p + |dz|^p) ^ (1/p)
first, second, third = the three smallest gaps

second - first is small   // a wall between two cells
third - first is small    // a bar, where three cells meet

// p decides the shape of "everything at one distance":
//   p = 1   steps along the axes added up, an octahedron
//   p = 2   the straight line, a sphere
//   p large the longest of the three steps, a cube
// the ball on each point is drawn in the same measure`;
