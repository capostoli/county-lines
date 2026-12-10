/* County Lines: the map projection of a board, and the fit of a satellite image to the board.
   Pure functions on numbers and arrays. No DOM. Runs in the browser and in Node.
   tools/build_board.py uses the same projection (Albers equal-area conic on a sphere). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CountyLinesGeo = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var RAD = Math.PI / 180;

  /* p is board.proj: { lon0, lat0, lat1, lat2, xMin, yMax, scale }.
     toBoard(lon, lat) gives board units. toGeo(x, y) gives longitude and latitude. */
  function projection(p) {
    var n = (Math.sin(p.lat1 * RAD) + Math.sin(p.lat2 * RAD)) / 2;
    var c = Math.pow(Math.cos(p.lat1 * RAD), 2) + 2 * n * Math.sin(p.lat1 * RAD);
    var rho0 = Math.sqrt(c - 2 * n * Math.sin(p.lat0 * RAD)) / n;
    return {
      toBoard: function (lon, lat) {
        var rho = Math.sqrt(c - 2 * n * Math.sin(lat * RAD)) / n;
        var th = n * (lon - p.lon0) * RAD;
        return [(rho * Math.sin(th) - p.xMin) * p.scale, (p.yMax - (rho0 - rho * Math.cos(th))) * p.scale];
      },
      toGeo: function (x, y) {
        var X = x / p.scale + p.xMin;
        var Y = rho0 - (p.yMax - y / p.scale);
        var rho = Math.sqrt(X * X + Y * Y);
        return [p.lon0 + Math.atan2(X, Y) / n / RAD, Math.asin((c - rho * rho * n * n) / (2 * n)) / RAD];
      }
    };
  }

  /* A pixel of the source image with no picture. The image service gives white where it has
     no image (the sea, and some closed areas) and black in some closed areas. */
  function empty(d, k) {
    return (d[k] >= 248 && d[k + 1] >= 248 && d[k + 2] >= 248) || (d[k] <= 3 && d[k + 1] <= 3 && d[k + 2] <= 3);
  }

  /* Draw the satellite image in the projection of the board.
       src   { data, w, h }: RGBA pixels of the image. The image is a plain grid of longitude
             and latitude: sat.west to sat.east, sat.north to sat.south.
       out   { x, y, w, h, scale }: the board point of the top left corner, the size in pixels,
             and the pixels for each board unit.
     Returns the RGBA pixels of the result. A place with no picture is transparent. */
  function warp(src, sat, proj, out) {
    var P = projection(proj);
    var sd = src.data, sw = src.w, sh = src.h;
    var res = new Uint8ClampedArray(out.w * out.h * 4);
    var fx = sw / (sat.east - sat.west);
    var fy = sh / (sat.north - sat.south);
    /* The source position is calculated exactly on a grid of each 16th pixel. Between the
       grid points it is a linear mix: the projection is almost flat across 16 pixels. */
    var STEP = 16;
    var gw = Math.ceil(out.w / STEP) + 1;
    var gh = Math.ceil(out.h / STEP) + 1;
    var GX = new Float64Array(gw * gh);
    var GY = new Float64Array(gw * gh);
    var i, j, k;
    for (j = 0; j < gh; j++) {
      for (i = 0; i < gw; i++) {
        var g = P.toGeo(out.x + (i * STEP + 0.5) / out.scale, out.y + (j * STEP + 0.5) / out.scale);
        GX[j * gw + i] = (g[0] - sat.west) * fx - 0.5;
        GY[j * gw + i] = (sat.north - g[1]) * fy - 0.5;
      }
    }
    var rowX = new Float64Array(gw);
    var rowY = new Float64Array(gw);
    for (j = 0; j < out.h; j++) {
      var gj = (j / STEP) | 0;
      var v = (j - gj * STEP) / STEP;
      for (i = 0; i < gw; i++) {
        k = gj * gw + i;
        rowX[i] = GX[k] + (GX[k + gw] - GX[k]) * v;
        rowY[i] = GY[k] + (GY[k + gw] - GY[k]) * v;
      }
      for (i = 0; i < out.w; i++) {
        var gi = (i / STEP) | 0;
        var u = (i - gi * STEP) / STEP;
        var sx = rowX[gi] + (rowX[gi + 1] - rowX[gi]) * u;
        var sy = rowY[gi] + (rowY[gi + 1] - rowY[gi]) * u;
        if (sx < -0.5 || sy < -0.5 || sx > sw - 0.5 || sy > sh - 0.5) continue;   // out of the image: transparent
        var x0 = Math.floor(sx), y0 = Math.floor(sy);
        var tx = sx - x0, ty = sy - y0;
        if (x0 < 0) { x0 = 0; tx = 0; }
        if (y0 < 0) { y0 = 0; ty = 0; }
        var x1 = x0 + 1 < sw ? x0 + 1 : x0;
        var y1 = y0 + 1 < sh ? y0 + 1 : y0;
        var a = (y0 * sw + x0) * 4, b = (y0 * sw + x1) * 4, c = (y1 * sw + x0) * 4, d = (y1 * sw + x1) * 4;
        var near = tx < 0.5 ? (ty < 0.5 ? a : c) : (ty < 0.5 ? b : d);
        if (empty(sd, near)) continue;
        var o = (j * out.w + i) * 4;
        if (empty(sd, a) || empty(sd, b) || empty(sd, c) || empty(sd, d)) {
          // At the edge of the picture: use the nearest pixel, so that no white mixes in.
          res[o] = sd[near]; res[o + 1] = sd[near + 1]; res[o + 2] = sd[near + 2];
        } else {
          var wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
          res[o] = sd[a] * wa + sd[b] * wb + sd[c] * wc + sd[d] * wd;
          res[o + 1] = sd[a + 1] * wa + sd[b + 1] * wb + sd[c + 1] * wc + sd[d + 1] * wd;
          res[o + 2] = sd[a + 2] * wa + sd[b + 2] * wb + sd[c + 2] * wc + sd[d + 2] * wd;
        }
        res[o + 3] = 255;
      }
    }
    return res;
  }

  return { projection: projection, warp: warp };
});
