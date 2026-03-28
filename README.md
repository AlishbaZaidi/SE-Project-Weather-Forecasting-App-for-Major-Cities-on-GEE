# 🌤️ WeatherSense — Weather Forecasting App for Major Asian Cities

**By Syeda Alishba Zaidi & Huzaifa Ahmed Khan**

---

> ⚠️ **Important — Please Read Before Using**
>
> This app processes **large satellite datasets** (ERA5/ECMWF) through Google Earth Engine.
> After opening the app, please **wait up to 7 minutes** for the linear regression models to finish computing and for results to appear on the map. This is expected behaviour — the app is not frozen.

---

## 🔗 Live App

👉 **[Open WeatherSense](https://ee-alishbazaidi8.projects.earthengine.app/view/weather-forecast-system-asia)**

---

## 📌 Problem Statement

Many cities across Asia face unpredictable weather, making it difficult for individuals to plan daily activities, businesses to operate effectively, and governments to manage resources. Existing weather tools often focus on larger regional scales, neglecting city-level predictions.

**Our question:** How can we forecast temperature and rainfall for major Asian cities accurately, using real-time satellite data, and provide users with future weather predictions?

---

## 💡 What is WeatherSense?

WeatherSense is an interactive Google Earth Engine web application that provides:

- **Real-time weather data** for 24 major Asian cities
- **7-day forecasts** for temperature and rainfall
- **Interactive heatmaps** across the entire Asian continent
- **Machine learning predictions** powered by linear regression on ERA5 satellite data

---

## ✨ Key Features

| Feature | Description |
|---------|-------------|
| 🌡️ Real-time Temperature & Rainfall | Current weather conditions fetched live from ECMWF ERA5 |
| 📅 7-Day Forecast | Temperature (°C) and rainfall (inches) predictions for the next week |
| 🗺️ Interactive Heatmap | Toggle between temperature and rainfall visualisation layers across Asia |
| 🏙️ City Selection | Choose from 24 predefined Asian cities for specific forecasts |
| 📍 Clickable Map | Click anywhere on the map to see real-time temperature and coordinates |
| 🎨 Colour-coded Legends | Blue-to-red gradient for temperature; white-to-dark-blue for rainfall |

---

## 🏙️ Supported Cities (24 Cities)

Tokyo, Delhi, Istanbul, Karachi, Lahore, Islamabad, Mumbai, Beijing, Shanghai, Bangkok, Jakarta, Dhaka, Kolkata, Tehran, Baghdad, Riyadh, Kabul, Kathmandu, Colombo, Yangon, Hanoi, Manila, Kuala Lumpur, Singapore

---

## 🗃️ Data Sources

| Dataset | Purpose |
|---------|---------|
| **ERA5 (ECMWF)** via Google Earth Engine | Temperature, rainfall, and meteorological parameters |
| **Real-time satellite imagery** | Current weather visualisation on map |

- Temperature: converted from **Kelvin → Celsius**
- Rainfall: converted from **metres → inches**

---

## 🧠 How It Works

```
User Opens App
      ↓
Linear Regression Applied on ERA5 Historical Data
(⏳ This step processes large satellite data — please wait up to 7 minutes)
      ↓
User Selects Heatmap Type (Temperature / Rainfall)
      ↓
System Fetches & Displays Heatmap Across Asia
      ↓
User Selects a City from Dropdown
      ↓
System Fetches Forecast Data for That City
      ↓
7-Day Forecast + Updated Heatmap Displayed
      ↓
User Closes App → Final State
```

---

## 🏗️ System Architecture

```
┌─────────────────────────────────────────────────────┐
│                   Frontend (GEE UI)                  │
│  Dropdown menus, heatmap layers, forecast panel     │
│  Clickable map with real-time temperature labels    │
└──────────────────────┬──────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────┐
│                Backend (GEE Script)                  │
│  API calls to Google Earth Engine                   │
│  Linear Regression Forecasting Model                │
│  Data conversion (Kelvin to Celsius, m to inches)   │
└──────────────────────┬──────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────┐
│           Google Earth Engine API                    │
│           ERA5 / ECMWF Dataset                      │
└─────────────────────────────────────────────────────┘
```

---

## 📐 Design Documents

The following documents are included in this repository:

| Document | Description |
|----------|-------------|
| `SRS_ASIA_WEATHER_FORECAST_SYSTEM.pdf` | Software Requirements Specification |
| `SDS_ASIA_WEATHER_FORECAST_SYSTEM.pdf` | Software Design Specification — includes Class, Sequence, State & Activity Diagrams |
| `Software_Presentation.pdf` | Project presentation slides |
| `SWEProjectGEEScript.js` | Full Google Earth Engine JavaScript source code |

---

## 📊 UML Diagrams

**Key Classes:** `WeatherDataRetriever`, `ForecastModel`, `MapVisualizer`, `PanelManager`, `LegendManager`, `City`, `WeatherData`, `UIComponent`

**Use Cases:**
1. Get Weather Data for a City — fetches real-time ERA5 data, converts units, displays result
2. Forecast Weather Data — applies linear regression on historical data, outputs 7-day forecast
3. Map Weather Zones — renders sunny/rainy zone overlays across Asia
4. Interactive Map Visualisation — click any point to see real-time temperature + coordinates

---

## ⚙️ Requirements

- Modern web browser (Google Chrome or Mozilla Firefox recommended)
- Stable internet connection
- No installation required — runs entirely in the browser via Google Earth Engine

---

## 🚧 Challenges Faced

- **Data Accuracy** — Handling cloud coverage and anomalies in ERA5 satellite data
- **Real-time Performance** — Processing large datasets without UI degradation
- **Geospatial Complexity** — Integrating temperature and rainfall layers on a live interactive map
- **UI Design** — Building an intuitive interface for non-technical users

---

## 🔮 Future Plans

- Add weather alerts and personalised forecasts per user
- Incorporate weather-related tips (best time to travel, rain advisories, etc.)
- Expand to more cities and regions beyond Asia
- Integrate multiple satellite data sources for higher accuracy and redundancy

---

## 📚 Methodology

| Aspect | Detail |
|--------|--------|
| Development Methodology | Agile — iterative with continuous feedback |
| ML Model | Linear Regression on ERA5 historical time-series data |
| Forecasting Horizon | 7 days |
| Data Processing | Google Earth Engine server-side computation |
