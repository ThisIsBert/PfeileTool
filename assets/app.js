(function () {
  const map = L.map("map", {
    worldCopyJump: true,
    zoomSnap: 0.25,
    zoomDelta: 0.25,
  }).setView([46, -20], 3.5);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> Mitwirkende',
  }).addTo(map);

  const defaults = {
    start: L.latLng(52.52, 13.405),
    control: L.latLng(60, -10),
    end: L.latLng(40.7128, -74.006),
    shaftWidth: 20,
    headWidth: 60,
    headLength: 0.2,
    samples: 48,
  };

  const sliderElements = {
    shaftWidth: document.getElementById("shaftWidth"),
    headWidth: document.getElementById("headWidth"),
    headLength: document.getElementById("headLength"),
    samples: document.getElementById("samples"),
  };

  const valueElements = {
    shaftWidth: document.getElementById("shaftWidthValue"),
    headWidth: document.getElementById("headWidthValue"),
    headLength: document.getElementById("headLengthValue"),
    samples: document.getElementById("samplesValue"),
  };

  const resetButton = document.getElementById("resetButton");
  const centerControlButton = document.getElementById("centerControlButton");

  function createMarker(position, label) {
    const marker = L.marker(position, { draggable: true });
    marker.bindTooltip(label, {
      permanent: true,
      direction: "top",
      className: "marker-label",
      offset: [0, -4],
    });
    marker.addTo(map);
    marker.on("drag", updateArrow);
    marker.on("dragend", updateArrow);
    return marker;
  }

  const startMarker = createMarker(defaults.start, "Start");
  const controlMarker = createMarker(defaults.control, "Krümmung");
  const endMarker = createMarker(defaults.end, "Spitze");

  const arrowPolygon = L.polygon([], {
    color: "#0b7285",
    weight: 1,
    fillColor: "#38bdf8",
    fillOpacity: 0.72,
    interactive: false,
  }).addTo(map);

  const centerLine = L.polyline([], {
    color: "#0ea5e9",
    weight: 1.4,
    dashArray: "6 6",
    opacity: 0.5,
    interactive: false,
  }).addTo(map);

  function getCurrentSettings() {
    return {
      shaftWidth: Number(sliderElements.shaftWidth.value),
      headWidth: Number(sliderElements.headWidth.value),
      headLength: Number(sliderElements.headLength.value),
      samples: Number(sliderElements.samples.value),
    };
  }

  function updateSliderLabels(settings) {
    valueElements.shaftWidth.textContent = `${settings.shaftWidth.toFixed(0)} px`;
    valueElements.headWidth.textContent = `${settings.headWidth.toFixed(0)} px`;
    valueElements.headLength.textContent = `${Math.round(
      settings.headLength * 100
    )} %`;
    valueElements.samples.textContent = `${settings.samples}`;
  }

  function evaluateBezier(start, control, end, t) {
    const oneMinusT = 1 - t;
    const x =
      oneMinusT * oneMinusT * start.x +
      2 * oneMinusT * t * control.x +
      t * t * end.x;
    const y =
      oneMinusT * oneMinusT * start.y +
      2 * oneMinusT * t * control.y +
      t * t * end.y;
    return L.point(x, y);
  }

  function computeArrowGeometry(startLatLng, controlLatLng, endLatLng, options) {
    const start = map.latLngToLayerPoint(startLatLng);
    const control = map.latLngToLayerPoint(controlLatLng);
    const end = map.latLngToLayerPoint(endLatLng);

    const sampleCount = Math.max(12, Math.round(options.samples));
    const centerPoints = [];
    const cumulativeDistances = [0];
    let totalLength = 0;

    for (let i = 0; i <= sampleCount; i += 1) {
      const t = i / sampleCount;
      const point = evaluateBezier(start, control, end, t);
      centerPoints.push(point);

      if (i > 0) {
        const prevPoint = centerPoints[i - 1];
        const segmentLength = Math.hypot(
          point.x - prevPoint.x,
          point.y - prevPoint.y
        );
        totalLength += segmentLength;
        cumulativeDistances.push(totalLength);
      }
    }

    if (totalLength === 0) {
      return null;
    }

    const headLengthPixels = Math.max(
      totalLength * Math.min(Math.max(options.headLength, 0.05), 0.9),
      8
    );
    const baseDistance = Math.max(totalLength - headLengthPixels, 0);
    const headDistance = Math.max(totalLength - baseDistance, 1e-6);

    let headBaseIndex = cumulativeDistances.findIndex(
      (distance) => distance >= baseDistance
    );
    if (headBaseIndex === -1) {
      headBaseIndex = centerPoints.length - 1;
    }

    const leftSide = [];
    const rightSide = [];

    for (let i = 0; i < centerPoints.length; i += 1) {
      const current = centerPoints[i];
      const prev = centerPoints[Math.max(i - 1, 0)];
      const next = centerPoints[Math.min(i + 1, centerPoints.length - 1)];

      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const length = Math.hypot(dx, dy) || 1;
      const normalX = -dy / length;
      const normalY = dx / length;

      let width = options.shaftWidth;
      if (i >= headBaseIndex) {
        const travelled = cumulativeDistances[i] - baseDistance;
        const ratio = Math.min(Math.max(travelled / headDistance, 0), 1);
        const taper = options.headWidth * (1 - ratio);
        width = Math.max(taper, 2);
      }

      const halfWidth = width / 2;
      leftSide.push(
        L.point(current.x + normalX * halfWidth, current.y + normalY * halfWidth)
      );
      rightSide.push(
        L.point(current.x - normalX * halfWidth, current.y - normalY * halfWidth)
      );
    }

    const polygonPoints = leftSide.concat(rightSide.reverse());
    const polygonLatLngs = polygonPoints.map((point) =>
      map.layerPointToLatLng(point)
    );
    const centerLatLngs = centerPoints.map((point) =>
      map.layerPointToLatLng(point)
    );

    return { polygonLatLngs, centerLatLngs };
  }

  function updateArrow() {
    const settings = getCurrentSettings();
    updateSliderLabels(settings);

    const geometry = computeArrowGeometry(
      startMarker.getLatLng(),
      controlMarker.getLatLng(),
      endMarker.getLatLng(),
      settings
    );

    if (!geometry) {
      arrowPolygon.setLatLngs([]);
      centerLine.setLatLngs([]);
      return;
    }

    arrowPolygon.setLatLngs([geometry.polygonLatLngs]);
    centerLine.setLatLngs(geometry.centerLatLngs);
  }

  Object.values(sliderElements).forEach((input) => {
    input.addEventListener("input", updateArrow);
  });

  resetButton.addEventListener("click", () => {
    startMarker.setLatLng(defaults.start);
    controlMarker.setLatLng(defaults.control);
    endMarker.setLatLng(defaults.end);

    sliderElements.shaftWidth.value = defaults.shaftWidth;
    sliderElements.headWidth.value = defaults.headWidth;
    sliderElements.headLength.value = defaults.headLength;
    sliderElements.samples.value = defaults.samples;

    map.flyTo([46, -20], 3.5, { duration: 0.8 });
    updateArrow();
  });

  centerControlButton.addEventListener("click", () => {
    const start = startMarker.getLatLng();
    const end = endMarker.getLatLng();
    const midLat = (start.lat + end.lat) / 2 + 10;
    const midLng = (start.lng + end.lng) / 2;
    controlMarker.setLatLng([midLat, midLng]);
    updateArrow();
  });

  map.on("zoomend", updateArrow);
  map.on("resize", updateArrow);

  updateArrow();
})();
