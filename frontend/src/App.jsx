
import { useState, useEffect } from 'react';

import Map, {
  Marker,
  Source,
  Layer,
  Popup,
} from 'react-map-gl/maplibre';

import { setWorkerUrl } from 'maplibre-gl';

import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

import {
  Search,
  MapPin,
  Plus,
  Trash2,
  SlidersHorizontal,
  RotateCcw,
  CalendarDays,
  MapPinned,
  Ticket,
  LoaderCircle,
  AlertCircle,
  X,
  LocateFixed,
} from 'lucide-react';

import 'maplibre-gl/dist/maplibre-gl.css';
import './App.css';

setWorkerUrl(workerUrl);

const MOSCOW = {
  latitude: 55.751244,
  longitude: 37.618423,
};

const OSM_STYLE = {
  version: 8,
  sources: {
    openstreetmap: {
      type: 'raster',
      tiles: [
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'openstreetmap',
      type: 'raster',
      source: 'openstreetmap',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function createCircle(point, steps = 64) {
  const coordinates = [];
  const earthRadius = 6371000;

  const latitude = (point.lat * Math.PI) / 180;
  const longitude = (point.lng * Math.PI) / 180;
  const angularDistance = point.radius / earthRadius;

  for (let i = 0; i <= steps; i++) {
    const bearing = (2 * Math.PI * i) / steps;

    const circleLatitude = Math.asin(
      Math.sin(latitude) * Math.cos(angularDistance) +
      Math.cos(latitude) * Math.sin(angularDistance) *
      Math.cos(bearing)
    );

    const circleLongitude =
      longitude +
      Math.atan2(
        Math.sin(bearing) *
        Math.sin(angularDistance) *
        Math.cos(latitude),
        Math.cos(angularDistance) -
        Math.sin(latitude) * Math.sin(circleLatitude)
      );

    coordinates.push([
      (circleLongitude * 180) / Math.PI,
      (circleLatitude * 180) / Math.PI,
    ]);
  }

  return coordinates;
}

function formatDate(dateString) {
  if (!dateString) return 'Дата не указана';

  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) {
    return 'Дата не указана';
  }

  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDistance(distance) {
  if (distance == null) return '—';

  if (distance < 1000) {
    return `${Math.round(distance)} м`;
  }

  return `${(distance / 1000).toFixed(2)} км`;
}

function App() {
  const [points, setPoints] = useState([]);

  const [viewState, setViewState] = useState({
    ...MOSCOW,
    zoom: 11,
  });

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Выбранное мероприятие на карте
  const [selectedEvent, setSelectedEvent] = useState(null);

  // Поиск мероприятий при изменении точек
  useEffect(() => {
    if (points.length === 0) {
      setEvents([]);
      setLoading(false);
      setError('');
      setSelectedEvent(null);
      return;
    }

    let cancelled = false;

    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');

      try {
        const responses = await Promise.all(
          points.map(async (point) => {
            const params = new URLSearchParams({
              latitude: String(point.lat),
              longitude: String(point.lng),
              radius_m: String(point.radius),
            });

            const response = await fetch(
              `/api/v1/events/nearby?${params}`
            );

            if (!response.ok) {
              throw new Error(
                `Ошибка сервера: ${response.status}`
              );
            }

            const result = await response.json();

            if (!Array.isArray(result.data)) {
              throw new Error(
                'Неожиданный формат ответа API'
              );
            }

            return result.data;
          })
        );

        if (cancelled) return;

        // Пересечение результатов всех точек
        const commonEvents = responses[0]
          .filter((event) =>
            responses.every((response) =>
              response.some((item) => item.id === event.id)
            )
          )
          .map((event) => ({
            ...event,
            distances: responses.map((response) =>
              response.find((item) => item.id === event.id).distance_m
            ),
          }));

        setEvents(commonEvents);

        // Сбрасываем выбранное событие после нового поиска
        setSelectedEvent(null);

      } catch (err) {
        if (!cancelled) {
          setError(
            err.message || 'Не удалось загрузить мероприятия'
          );
          setEvents([]);
          setSelectedEvent(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [points]);

  function addPoint(position) {
    setPoints((previous) => [
      ...previous,
      {
        id: Date.now() + Math.random(),
        lat: position.lat,
        lng: position.lng,
        radius: 1000,
      },
    ]);
  }

  function removePoint(id) {
    setPoints((previous) =>
      previous.filter((point) => point.id !== id)
    );
  }

  function changeRadius(id, radius) {
    setPoints((previous) =>
      previous.map((point) =>
        point.id === id
          ? { ...point, radius: Number(radius) }
          : point
      )
    );
  }

  function clearPoints() {
    setPoints([]);
    setSelectedEvent(null);
  }

  // Переход карты к событию
  function focusEvent(event) {
    const venue = event.venue;

    if (!venue) return;

    setSelectedEvent(event);

    setViewState((previous) => ({
      ...previous,
      latitude: venue.latitude,
      longitude: venue.longitude,
      zoom: 14,
    }));
  }

  // GeoJSON кругов
  const circleData = {
    type: 'FeatureCollection',
    features: points.map((point) => ({
      type: 'Feature',
      properties: {
        id: point.id,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [createCircle(point)],
      },
    })),
  };

  return (
    <div className="app">

      <aside className="sidebar">

        <div className="brand">
          <div className="brand-icon">
            <MapPin size={24} />
          </div>

          <div>
            <h1>EventMap</h1>
            <span>ПОИСК СОБЫТИЙ</span>
          </div>
        </div>

        <div className="sidebar-content">

          <div className="section-title">
            <SlidersHorizontal size={18} />
            <h2>Параметры поиска</h2>
          </div>

          <p className="hint">
            Нажми на карту, чтобы добавить точку поиска.
          </p>

          <button
            className="add-button"
            onClick={() =>
              addPoint({
                lat: MOSCOW.latitude,
                lng: MOSCOW.longitude,
              })
            }
          >
            <Plus size={18} />
            Добавить точку в центре Москвы
          </button>

          <div className="points-header">
            <span>ТОЧКИ ПОИСКА</span>
            <span className="counter">{points.length}</span>
          </div>

          {points.length === 0 && (
            <div className="empty-state">
              <MapPin size={28} />
              <p>Пока нет точек поиска</p>
              <span>
                Добавь точку кнопкой выше или нажми на карту
              </span>
            </div>
          )}

          {points.map((point, index) => (
            <div className="point-card" key={point.id}>

              <div className="point-card-top">
                <strong>Точка {index + 1}</strong>

                <button
                  className="delete-button"
                  onClick={() => removePoint(point.id)}
                  title="Удалить точку"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="coordinates">
                {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
              </div>

              <label>
                Радиус: {(point.radius / 1000).toFixed(1)} км
              </label>

              <input
                type="range"
                min="100"
                max="10000"
                step="100"
                value={point.radius}
                onChange={(event) =>
                  changeRadius(point.id, event.target.value)
                }
              />

            </div>
          ))}

          {points.length > 0 && (
            <button
              className="add-button"
              onClick={clearPoints}
              style={{
                marginTop: '15px',
                background: '#343b4c',
              }}
            >
              <RotateCcw size={17} />
              Очистить все точки
            </button>
          )}

        </div>

        <div className="sidebar-footer">
          <span>EventMap · Лабораторная работа №3</span>
          <span>Вариант 32</span>
        </div>

      </aside>

      <main className="main-content">

        <header className="topbar">
          <div>
            <h2>Поиск городских событий</h2>
            <p>
              Найди мероприятия в нескольких зонах одновременно
            </p>
          </div>

          <div className="status">
            <span className="status-dot"></span>
            Карта доступна
          </div>
        </header>

        <section className="map-section">

          <div className="map-toolbar">

            <div className="map-title">
              <MapPin size={18} />
              Интерактивная карта
            </div>

            <span>
              Синие маркеры — точки поиска, розовые — события
            </span>

          </div>

          <div
            style={{
              width: '100%',
              height: '440px',
              minHeight: '440px',
              position: 'relative',
            }}
          >

            <Map
              {...viewState}
              onMove={(event) =>
                setViewState(event.viewState)
              }
              onClick={(event) =>
                addPoint(event.lngLat)
              }
              mapStyle={OSM_STYLE}
              style={{
                width: '100%',
                height: '440px',
                position: 'relative',
              }}
              onError={(event) =>
                console.error('Ошибка MapLibre:', event.error)
              }
              onLoad={() =>
                console.log('Карта MapLibre загружена')
              }
            >

              <Source
                id="search-circles"
                type="geojson"
                data={circleData}
              >

                <Layer
                  id="circle-fill"
                  type="fill"
                  paint={{
                    'fill-color': '#3478f6',
                    'fill-opacity': 0.18,
                  }}
                />

                <Layer
                  id="circle-outline"
                  type="line"
                  paint={{
                    'line-color': '#3478f6',
                    'line-width': 2,
                  }}
                />

              </Source>

              {/* Маркеры точек поиска */}
              {points.map((point, index) => (
                <Marker
                  key={point.id}
                  latitude={point.lat}
                  longitude={point.lng}
                  anchor="bottom"
                >
                  <div
                    className="map-marker"
                    title={`Точка ${index + 1}`}
                  >
                    <MapPin
                      size={30}
                      fill="#3478f6"
                      color="white"
                    />
                  </div>
                </Marker>
              ))}

              {/* Маркеры найденных мероприятий */}
              {events.map((event) => {
                const venue = event.venue;

                if (
                  venue?.latitude == null ||
                  venue?.longitude == null
                ) {
                  return null;
                }

                return (
                  <Marker
                    key={event.id}
                    latitude={venue.latitude}
                    longitude={venue.longitude}
                    anchor="bottom"
                  >
                    <button
                      type="button"
                      className={`event-map-marker ${
                        selectedEvent?.id === event.id
                          ? 'selected'
                          : ''
                      }`}
                      title={event.title}
                      onClick={(clickEvent) => {
                        clickEvent.stopPropagation();
                        focusEvent(event);
                      }}
                    >
                      <MapPin size={21} />
                    </button>
                  </Marker>
                );
              })}

              {/* Всплывающая карточка выбранного события */}
              {selectedEvent?.venue && (
                <Popup
                  latitude={selectedEvent.venue.latitude}
                  longitude={selectedEvent.venue.longitude}
                  anchor="top"
                  closeButton={false}
                  closeOnClick={false}
                  onClose={() => setSelectedEvent(null)}
                  offset={12}
                >
                  <div className="event-popup">

                    <button
                      className="popup-close"
                      onClick={() => setSelectedEvent(null)}
                      title="Закрыть"
                    >
                      <X size={15} />
                    </button>

                    <strong>{selectedEvent.title}</strong>

                    <p>
                      {selectedEvent.venue.name}
                    </p>

                    <p>
                      {formatDate(selectedEvent.starts_at)}
                    </p>

                    <p>
                      {selectedEvent.price_rub != null
                        ? `${selectedEvent.price_rub} ₽`
                        : 'Цена не указана'}
                    </p>

                    <button
                      className="popup-details-button"
                      onClick={() => {
                        const element = document.getElementById(
                          `event-${selectedEvent.id}`
                        );

                        element?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'center',
                        });
                      }}
                    >
                      К мероприятию
                    </button>

                  </div>
                </Popup>
              )}

            </Map>

          </div>

        </section>

        <section className="results-section">

          <div className="results-heading">

            <div>
              <h3>Результаты поиска</h3>

              <p>
                События, находящиеся во всех выбранных зонах
              </p>
            </div>

            <span className="results-count">
              {events.length} событий
            </span>

          </div>

          {loading && (
            <div className="results-empty">
              <LoaderCircle size={30} />
              <h4>Ищем мероприятия</h4>
              <p>
                Получаем результаты для всех точек поиска...
              </p>
            </div>
          )}

          {!loading && error && (
            <div className="results-empty">
              <AlertCircle size={30} />
              <h4>Не удалось загрузить мероприятия</h4>
              <p>{error}</p>
            </div>
          )}

          {!loading && !error && points.length === 0 && (
            <div className="results-empty">
              <Search size={30} />
              <h4>Настрой точки поиска</h4>
              <p>
                Добавь одну или несколько точек и задай радиус каждой из них.
              </p>
            </div>
          )}

          {!loading &&
            !error &&
            points.length > 0 &&
            events.length === 0 && (
              <div className="results-empty">
                <Search size={30} />
                <h4>Мероприятия не найдены</h4>
                <p>
                  Попробуй увеличить радиус поиска или изменить положение точек.
                </p>
              </div>
            )}

          {!loading &&
            !error &&
            events.length > 0 && (
              <div className="events-list">

                {events.map((event) => (
                  <article
                    className={`event-card ${
                      selectedEvent?.id === event.id
                        ? 'event-card-selected'
                        : ''
                    }`}
                    id={`event-${event.id}`}
                    key={event.id}
                  >

                    <div className="event-card-content">

                      <h4>{event.title}</h4>

                      <div className="event-info">
                        <CalendarDays size={16} />
                        <span>
                          {formatDate(event.starts_at)}
                        </span>
                      </div>

                      {event.venue && (
                        <>
                          <div className="event-info">
                            <MapPinned size={16} />
                            <span>
                              {event.venue.name}
                            </span>
                          </div>

                          <div className="event-info">
                            <MapPin size={16} />
                            <span>
                              {event.venue.formatted_address}
                            </span>
                          </div>
                        </>
                      )}

                      <div className="event-info">
                        <Ticket size={16} />
                        <span>
                          {event.price_rub != null
                            ? `${event.price_rub} ₽`
                            : 'Цена не указана'}
                        </span>
                      </div>

                      <div className="event-distances">
                        <strong>
                          Расстояние до точек:
                        </strong>

                        {event.distances.map((distance, index) => (
                          <span key={index}>
                            Точка {index + 1}: {formatDistance(distance)}
                          </span>
                        ))}
                      </div>

                    </div>

                    <div className="event-card-actions">
                      <button
                        className="show-on-map-button"
                        onClick={() => focusEvent(event)}
                      >
                        <LocateFixed size={15} />
                        На карте
                      </button>

                      <div className="event-status">
                        {event.status === 'published'
                          ? 'Опубликовано'
                          : event.status}
                      </div>
                    </div>

                  </article>
                ))}

              </div>
            )}

        </section>

      </main>

    </div>
  );
}

export default App;
