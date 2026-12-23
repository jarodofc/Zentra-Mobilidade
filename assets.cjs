const fs = require('fs'),
  icons = require('lucide');
const wanted =
  'BusFront TramFront Route Map MapPinned MapPin LocateFixed Clock3 Clock Search Star Bell BellRing BellOff Bus Layers3 Locate Moon Sun CircleHelp CircleAlert Info Plus Minus ExternalLink ChevronRight ChevronDown ArrowLeft ChevronLeft ArrowRight ArrowUpRight ArrowUpDown ArrowDownUp ListFilter Navigation Navigation2 RefreshCw X Radio WifiOff Footprints Check CheckCheck CheckCircle2 Focus Maximize2 Minimize2 Share2 Copy PanelLeftClose PanelLeftOpen Send Compass Heart TriangleAlert ArrowRightLeft Timer CircleDot Circle Ellipsis SlidersHorizontal LoaderCircle SquareArrowOutUpRight Waypoints Satellite Activity MoveRight Accessibility'.split(
    ' ',
  );
const defs = wanted
  .map(
    (k) =>
      '<symbol id="ico' +
      k +
      '" viewBox="0 0 24 24">' +
      icons[k]
        .map(
          ([tag, obj]) =>
            '<' +
            tag +
            ' ' +
            Object.entries(obj)
              .map(([name, value]) => name + '="' + value + '"')
              .join(' ') +
            '/>',
        )
        .join('') +
      '</symbol>',
  )
  .join('');
fs.writeFileSync(
  'public/icons.js',
  "document.getElementById('symbols').innerHTML=" + JSON.stringify(defs),
);
for (const [from, name] of Object.entries({
  'maplibre-gl/dist/maplibre-gl-csp.js': 'gl.js',
  'maplibre-gl/dist/maplibre-gl-csp-worker.js': 'worker.js',
  'maplibre-gl/dist/maplibre-gl.css': 'gl.css',
  '@maplibre/maplibre-gl-leaflet/leaflet-maplibre-gl.js': 'adapter.js',
}))
  fs.copyFileSync('node_modules/' + from, 'public/' + name);
for (let lib of ['maplibre-gl/LICENSE.txt', '@maplibre/maplibre-gl-leaflet/LICENSE'])
  fs.appendFileSync('public/licencas.txt', '\n\n' + lib + '\n' + fs.readFileSync('node_modules/' + lib));
