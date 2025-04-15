import { fromLonLat, toLonLat } from "ol/proj";
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import TileLayer from 'ol/layer/WebGLTile.js';
import OSM from 'ol/source/OSM.js';
import { Vector as VectorSource } from "ol/source";
import VectorLayer from "ol/layer/Vector";
import TileWMS from 'ol/source/TileWMS.js';
import { Style, Icon, Stroke, Fill } from 'ol/style';
import Feature from 'ol/Feature';
import { Point, Polygon} from 'ol/geom';
import { defaults as defaultControls, ScaleLine } from "ol/control.js";

const defaultTileSize = 512; // размер тайла
const mapCenter = fromLonLat([37.6178, 55.7558]); // Moscow
const mapZoom = 11;
/**
 * базовый url
 */
const nspdBaseUrl = 'https://nspd.gov.ru/api/aeggis/v4';
const nspdLandAreaLayerName = 36048; // земельныне участки
const nspdLandAreaLabelLayerName = 36327; // подписи земельные участки
const wmsUrl_36048 = `${nspdBaseUrl}/${nspdLandAreaLayerName}/wms`;
const wmsUrl_36327 = `${nspdBaseUrl}/${nspdLandAreaLabelLayerName}/wms`;

/**
 * Добавит прямоугольник, показывающий границы тайла, для отладки
 * @param {array[integer, integer]} tileCoords индентификаторы тайла в EPSG:3857
 * @param {integer} zoom zoom карты
 */
function showTileBounds(tileCoords, zoom) {
  const equatorLength = 40075016.68;
  const halfEquatorLength = 20037508.34;

  debugSource.clear();

  // размер тайла в метрах для текущего масштаба
  const tileSizeInMeters = equatorLength / Math.pow(2, zoom);

  // расчет bbox границ тайла
  const minX = tileCoords[0] * tileSizeInMeters - halfEquatorLength;
  const maxX = minX + tileSizeInMeters;
  const minY = halfEquatorLength - (tileCoords[1] + 1) * tileSizeInMeters;
  const maxY = minY + tileSizeInMeters;

  const tilePolygon = new Feature({
    geometry: new Polygon([[
      [minX, minY], [maxX, minY],
      [maxX, maxY], [minX, maxY],
      [minX, minY]
    ]])
  });

  debugSource.addFeature(tilePolygon);

  // для отладки
  // tileSizeInMeters должно быть равно 40075016.68 / 2^zoom
  // calculatedBbox должен совпадать с координатами тайла на карте  
  console.log('Проверка границ тайла:', {
    tileSizeInMeters: tileSizeInMeters,
    calculatedBbox: [minX, minY, maxX, maxY]
  });
}

/**
 * Преобразует координаты epsg:3857 в индентификаторы тайла
 * @param {decimal EPSG:3857} x точки клика
 * @param {decimal EPSG:3857} y точки клика
 * @param {integer} zoom zoom карты
 * @returns {array[integer, integer]} индентификаторы тайла, номер тайла по горизонтали слева направо, номер тайла по вертикали сверху вниз
 */
function getTileCoordinates(x, y, zoom) {
  const equatorLength = 40075016.68;
  const halfEquatorLength = 20037508.34;

  const scale = Math.pow(2, zoom);
  const tx = (x + halfEquatorLength) / (equatorLength / scale);
  const ty = (halfEquatorLength - y) / (equatorLength / scale);
  return [Math.floor(tx), Math.floor(ty)];
}

/**
 * Преобразует координаты EPSG:3857 в координаты внутри тайла
 * @param {decimal EPSG:3857} x точки клика
 * @param {decimal EPSG:3857} y точки клика
 * @param {integer} zoom zoom карты
 * @param {integer} tileSize размер тайла
 * @returns {array[integer, integer]} координтаы внутри тайла слева сверху направо вниз
 */
function getTilePixelCoordinates(x, y, zoom, tileSize = defaultTileSize) {
  const equatorLength = 40075016.68;
  const halfEquatorLength = 20037508.34;

  const scale = Math.pow(2, zoom);
  const worldSize = tileSize * scale;

  const pixelX = ((x + halfEquatorLength) / equatorLength) * worldSize;
  const pixelY = ((halfEquatorLength - y) / equatorLength) * worldSize;
  
  return [
    Math.floor(pixelX % tileSize),
    Math.floor(pixelY % tileSize),
  ];
}

/**
 * Получит bbox тайла
 * @param {array[integer, integer]} tileCoords индентификаторы тайла в EPSG:3857
 * @param {integer} zoom zoom карты
 * @param {integer} tileSize размер тайла
 * @returns {array[decimal EPSG:3857, decimal EPSG:3857, decimal EPSG:3857, decimal EPSG:3857]} minX, minY, maxX, maxY
 */
function getTileBbox(tileCoords, zoom, tileSize = defaultTileSize) {
  const equatorLength = 40075016.68;
  const halfEquatorLength = 20037508.34;
  
  const scale = Math.pow(2, zoom);
  const resolution = equatorLength / (tileSize * scale);
  
  return [
    tileCoords[0] * tileSize * resolution - halfEquatorLength, // minX
    halfEquatorLength - (tileCoords[1] + 1) * tileSize * resolution, // minY
    (tileCoords[0] + 1) * tileSize * resolution - halfEquatorLength, // maxX
    halfEquatorLength - tileCoords[1] * tileSize * resolution // maxY
  ];
}

// создаст слой для маркеров
const markerSource = new VectorSource();
const markerLayer = new VectorLayer({
  source: markerSource
});
markerLayer.setZIndex(100);
// стиль маркера
const markerStyle = new Style({
  image: new Icon({
    src: 'https://openlayers.org/en/latest/examples/data/icon.png',
    imgSize:[32,25],
    anchor: [0.5, 1],
    scale: 1
  }),
});

// создаст слой для отладки
const debugSource = new VectorSource();
const debugLayer = new VectorLayer({
  source: debugSource,
  style: new Style({
    stroke: new Stroke({
      color: '#ff0000',
      width: 3
    }),
    fill: new Fill({
      color: 'rgba(255,0,0,0.1)'
    })
  })
});

// создаст WMS layer 36048 - земельные участки
const wmsLayer_36048 = new TileLayer({
  source: new TileWMS({
    url: wmsUrl_36048,
    params: {
      LAYERS: nspdLandAreaLayerName,
      TILED: true,
      FORMAT: 'image/png',
      VERSION: '1.3.0',
      WIDTH: defaultTileSize.toString(),
      HEIGHT: defaultTileSize.toString(),
      CRS: 'EPSG:3857',
      BBOX: '',
    },
    tileSize: defaultTileSize,
    crossOrigin: 'anonymous',
  }),
});

// для отладки
// координаты загруженных тайлов должны совпадать с tileCoords из клика
// wmsLayer_36048.getSource().on('tileloadend', (evt) => {
//   const tile = evt.tile;
//   console.log('Загружен тайл:', tile.getTileCoord());
// });

// создаст WMS layer 36327 - подписи земельные участки
const wmsLayer_36327 = new TileLayer({
  source: new TileWMS({
    url: wmsUrl_36327,
    params: {
      LAYERS: nspdLandAreaLabelLayerName,
      TILED: true,
      FORMAT: 'image/png',
      VERSION: '1.3.0',
      WIDTH: defaultTileSize.toString(),
      HEIGHT: defaultTileSize.toString(),
      CRS: 'EPSG:3857',
      BBOX: '',
    },
    tileSize: defaultTileSize,
    crossOrigin: 'anonymous',
  }),
});

// слои
const layers = [
  new TileLayer({
    source: new OSM(),
  }),
  wmsLayer_36048,
  wmsLayer_36327,
  markerLayer,
  debugLayer,
];

// мастшаб
const scaleLineControl = new ScaleLine();

const map = new Map({
  target: 'map',
  projection: "EPSG:3857",
  controls: defaultControls({
    altShiftDragRotate: true,
    pinchRotate: true,
  }).extend([scaleLineControl]),
  layers: layers,
  view: new View({
    center: mapCenter,
    zoom: mapZoom,
  }),
});

map.on('click', (evt) => {
  // удалит все старые маркеры
  markerSource.clear();

  const bbox = map.getView().calculateExtent(map.getSize());
  const zoomLevel = Math.floor(map.getView().getZoom());
  
  // координаты клика
  const coordinate3857 = evt.coordinate;

  // получит индентификаторы самого тайла
  const tileCoords = getTileCoordinates(
    coordinate3857[0],
    coordinate3857[1],
    zoomLevel,
  );

  // получит координаты внутри тайла
  const tilePixelCoords = getTilePixelCoordinates(
    coordinate3857[0],
    coordinate3857[1],
    zoomLevel,
    defaultTileSize,
  );

  console.log('Координаты пикселя внутри тайла и zoom:', {
    x: tilePixelCoords[0],
    y: tilePixelCoords[1],
    zoomLevel,
  });

  console.log('Индентификаторы тайла:', tileCoords);
  // console.log('Координаты пикселя внутри тайла:', tilePixelCoords)

  // нарисует границы тайла
  showTileBounds(tileCoords, zoomLevel, defaultTileSize, coordinate3857);

  console.log('Параметры тайла:', {
    zoom: zoomLevel,
    tileCoords: tileCoords,
    tileSize: defaultTileSize,
    resolution: 40075016.68 / (defaultTileSize * Math.pow(2, zoomLevel))
  });

  // координаты маркера
  console.log('Координаты маркера (EPSG:4326):', toLonLat(coordinate3857));

  // получит BBOX тайла в EPSG:3857
  const tileBbox = getTileBbox(tileCoords, zoomLevel).join(',');
  console.log('BBOX тайла (WMS):', tileBbox);
  console.log('Пиксель в тайле:', tilePixelCoords[0], tilePixelCoords[1])

  // параметры запроса для информации по клику
  const queryParams = new URLSearchParams({
    REQUEST: "GetFeatureInfo",
    QUERY_LAYERS: nspdLandAreaLayerName,
    SERVICE: "WMS",
    VERSION: "1.3.0",
    FORMAT: "image/png",
    STYLES: "",
    TRANSPARENT: true,
    LAYERS: nspdLandAreaLayerName,
    RANDOM: Math.random(), // для примера 0.5567976179815831
    INFO_FORMAT: "application/json",
    FEATURE_COUNT: 10,
    I: tilePixelCoords[0],
    J: tilePixelCoords[1],
    WIDTH: defaultTileSize.toString(),
    HEIGHT: defaultTileSize.toString(),
    CRS: "EPSG:3857",
    BBOX: tileBbox,
  });

  const queryString = queryParams.toString();
  const nspdApiUrl = `${nspdBaseUrl}/${nspdLandAreaLayerName}/wms?${queryString}`;

  fetch(nspdApiUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`Ошибка сети, статус: ${response.status}`);
      return response.json()
    })
    .then((data) => {
      data.features.map((item) => {
        console.log('Кадастровый номер:', item.properties.options.cad_num);
        console.log('Адрес:', item.properties.options.readable_address);
      })
    })
    .catch((error) => {
      console.log(error);
    })

  // создаст новый маркер
  const newMarker = new Feature({
    geometry: new Point([coordinate3857[0], coordinate3857[1]])
  });
  newMarker.setStyle(markerStyle);

  // добавит маркер на слой
  markerSource.addFeature(newMarker);
  
  // выведит координаты клика в консоль
  console.log('Клик по координатам:', evt.coordinate);
})

map.render();
map.updateSize();