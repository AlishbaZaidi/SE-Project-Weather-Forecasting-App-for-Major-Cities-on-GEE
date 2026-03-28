// List of major cities (name + coordinates)
var cities = [
  {name: "Tokyo", coords: [139.6917, 35.6895]},
  {name: "Delhi", coords: [77.1025, 28.7041]},
  {name: "Shanghai", coords: [121.4737, 31.2304]},
  {name: "Dhaka", coords: [90.4125, 23.8103]},
  {name: "Seoul", coords: [126.978, 37.5665]},
  {name: "Istanbul", coords: [28.9784, 41.0082]},
  {name: "Jakarta", coords: [106.8456, -6.2088]},
  {name: "Bangkok", coords: [100.5018, 13.7563]},
  {name: "Karachi", coords: [67.0099, 24.8607]},
  {name: "Tehran", coords: [51.389, 35.6892]},
  {name: "Karbala", coords: [44.0249, 32.6075]},
  {name: "Sana'a", coords: [44.2075, 15.3694]},
  {name: "Damascus", coords: [36.2914, 33.5138]},
  {name: "Kabul", coords: [69.2075, 34.5553]},
  {name: "Riyadh", coords: [46.6753, 24.7136]},
  {name: "Muscat", coords: [58.3986, 23.5859]},
  {name: "Kathmandu", coords: [85.324, 27.7172]},
  {name: "Ulaanbaatar", coords: [106.9057, 47.8864]},
  {name: "Yangon", coords: [96.1951, 16.8661]},
  {name: "Hanoi", coords: [105.8544, 21.0285]},
  {name: "Almaty", coords: [76.8958, 43.2567]},
  {name: "Ashgabat", coords: [58.3794, 37.9514]},
  {name: "Kuala Lumpur", coords: [101.6869, 3.139]},
  {name: "Moscow", coords: [37.6173, 55.7558]}
];

// Load daily weather dataset (ERA5) including temperature and rainfall
var dataset = ee.ImageCollection("ECMWF/ERA5/DAILY")
                .select(['mean_2m_air_temperature', 'total_precipitation'])
                .filterDate('2019-01-01', '2025-04-28');

// Get first and last available weather images
var firstDate = ee.Date(dataset.first().date());
var lastDate = ee.Date(dataset.sort('system:time_start', false).first().date());
var latestImage = dataset.sort('system:time_start', false).first();

// Convert temperature from Kelvin to Celsius
var tempCelsius = latestImage.select('mean_2m_air_temperature').subtract(273.15);

// Convert precipitation from meters to inches
var rainfallInches = latestImage.select('total_precipitation').multiply(39.37);

// Define a region for Asia
var asiaRegion = ee.Geometry.Rectangle([25, -10, 150, 60]);

// Define temperature color palette
var tempVis = {
  min: -10, 
  max: 50, 
  palette: ['#0000ff', '#4e92f9', '#c9ed3a', '#ff9e00', '#ff0000']
};



// Clip temperature to Asia region and display heatmap
Map.addLayer(tempCelsius.clip(asiaRegion), tempVis, 'Asia Temperature Heatmap');

// Function to get real-time weather data for a city
function getCurrentWeather(city) {
  var region = ee.Geometry.Point(city.coords);
  
  var weatherData = latestImage.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: region,
    scale: 1000
  });

  var tempKelvin = ee.Number(weatherData.get('mean_2m_air_temperature'));
  var tempCelsius = tempKelvin.subtract(273.15);
  
  var rainMeters = ee.Number(weatherData.get('total_precipitation'));
  var rainInches = rainMeters.multiply(39.37); // Convert meters to inches
  
  return ee.Feature(region, { 
    'city': city.name,
    'temp_C': tempCelsius,
    'rainfall_inches': rainInches
  });
}

// Get real-time weather for all cities
var cityWeather = ee.FeatureCollection(cities.map(getCurrentWeather));

// Function to extract weather time series data for ML predictions
function getCityData(city) {
  var region = ee.Geometry.Point(city.coords);

  var weatherTimeSeries = dataset.map(function(image) {
    var data = image.reduceRegion({
      reducer: ee.Reducer.mean(),
      geometry: region,
      scale: 1000
    });

    var tempKelvin = ee.Number(data.get('mean_2m_air_temperature')); 
    var tempCelsius = tempKelvin.subtract(273.15);
    var rainfallInches = ee.Number(data.get('total_precipitation')).multiply(39.37);

    var dateNum = ee.Date(image.date()).difference(firstDate, 'day');

    return ee.Feature(null, {
      'city': city.name,
      'temp': tempCelsius,
      'rainfall': rainfallInches,
      'days_since_start': dateNum
    });
  });

  return weatherTimeSeries;
}

// Collect weather data for all cities
var allCitiesData = ee.FeatureCollection(
  cities.map(getCityData)
).flatten().filter(ee.Filter.notNull(['temp', 'rainfall']));

// Function to apply linear regression for forecasting temperature & rainfall
function fitRegression(cityName) {
  var cityData = allCitiesData.filter(ee.Filter.eq('city', cityName));

  var tempFit = cityData.reduceColumns({
    reducer: ee.Reducer.linearFit(),
    selectors: ['days_since_start', 'temp']
  });

  var rainFit = cityData.reduceColumns({
    reducer: ee.Reducer.linearFit(),
    selectors: ['days_since_start', 'rainfall']
  });

  return ee.Algorithms.If(
    tempFit.get('scale'), 
    ee.Feature(null, {
      'city': cityName,
      'temp_slope': tempFit.get('scale'),
      'temp_intercept': tempFit.get('offset'),
      'rain_slope': rainFit.get('scale'),
      'rain_intercept': rainFit.get('offset')
    }),
    null
  );
}

// Apply regression to all cities
var regressionResults = ee.FeatureCollection(
  cities.map(function(city) {
    return fitRegression(city.name);
  })
).filter(ee.Filter.notNull(['temp_slope', 'rain_slope']));

// Predict temperature and rainfall for the next 7 days
function predictWeather(cityFeature) {
  var cityName = cityFeature.get('city');
  var tempSlope = ee.Number(cityFeature.get('temp_slope'));
  var tempIntercept = ee.Number(cityFeature.get('temp_intercept'));
  var rainSlope = ee.Number(cityFeature.get('rain_slope'));
  var rainIntercept = ee.Number(cityFeature.get('rain_intercept'));

  var predictionStartDate = ee.Date(Date.now());
  var futureDates = ee.List.sequence(0, 6); // Next 7 days

  var predictions = futureDates.map(function(day) {
    var futureDate = predictionStartDate.advance(day, 'day');
    var dayNum = futureDate.difference(firstDate, 'day');

    var tempPredCelsius = tempSlope.multiply(dayNum).add(tempIntercept);
    var rainPredInches = rainSlope.multiply(dayNum).add(rainIntercept);

    return ee.Feature(null, {
      'city': cityName,
      'date': futureDate.format('YYYY-MM-dd'),
      'predicted_temp_C': tempPredCelsius,
      'predicted_rainfall_inches': rainPredInches
    });
  });

  return ee.FeatureCollection(predictions);
}

// Apply prediction to all cities
var futurePredictions = ee.FeatureCollection(
  regressionResults.map(predictWeather)
).flatten();

// Enable clicking on the map to show real-time temperature
function showTemp(clickedPoint) {
  var coords = [clickedPoint.lon, clickedPoint.lat];
  var region = ee.Geometry.Point(coords);

  var weatherData = latestImage.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: region,
    scale: 1000
  });

  var tempKelvin = ee.Number(weatherData.get('mean_2m_air_temperature'));
  var tempCelsius = tempKelvin.subtract(273.15);

  tempCelsius.evaluate(function(result) {
    if (result !== null) {
      Map.addLayer(region, {color: 'red'}, 'Selected Location');

      var tempLabel = ui.Label(
        'Location: (' + coords[1].toFixed(4) + ', ' + coords[0].toFixed(4) + 
        ') \nCurrent Temperature: ' + result.toFixed(2) + '°C'
      );
      Map.widgets().reset([tempLabel]);
      
    } else {
      print('Temperature data not available.');
    }
  });
}

// Add city markers to the map
cityWeather.evaluate(function(result) {
  result.features.forEach(function(feature) {
    var city = feature.properties.city;
    var temp = feature.properties.temp_C;
    
    if (temp !== null) {
      var marker = ui.Map.Layer(
        ee.Geometry.Point(feature.geometry.coordinates), 
        {color: 'blue'}, 
        city + ': ' + temp.toFixed(2) + '°C'
      );
      Map.add(marker);
    }
  });
});

// Enable clicking on the map to show temperature
Map.onClick(showTemp);

// Center map on Asia
Map.setCenter(90, 30, 3);

// Print results
print("Future Weather Predictions (Next 7 Days in 2025, Celsius & Inches):", futurePredictions);

// ---------------------------- UI ----------------------------- //
// ---------------------------- UI ----------------------------- //
var panelStyle = {
  backgroundColor: '#2c3e50',  // Solid dark color for the panel
  padding: '20px',
  width: '350px',
  borderRadius: '10px',
};

var panel = ui.Panel({ style: panelStyle });
ui.root.widgets().add(panel);
ui.root.setLayout(ui.Panel.Layout.flow('horizontal'));

// Title
panel.add(ui.Label({
  value: '🌦️WeatherSense',
  style: { 
    fontSize: '22px', 
    fontWeight: 'bold', 
    color: '#ecf0f1',  // Lighter text color for contrast
    margin: '10px 5px',
    backgroundColor: '#34495e', 
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  }
}));

// Description
panel.add(ui.Label({
  value: 'Explore weather forecasts including temperature, rainfall, and predictions across major Asian cities.',
  style: { 
    margin: '0 5px 20px 5px', 
    color: '#ecf0f1',  // Lighter text color for better contrast
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  }
}));

// ---------------------------- INTRO PANEL ----------------------------- //
// Intro panel
var introPanel = ui.Panel({
  style: {
    backgroundColor: '#2c3e50',  // Solid dark color for the panel
    padding: '20px',
    width: '350px',
    borderRadius: '10px',
    shown: true  // Make sure the intro panel is shown at the start
  }
});

introPanel.add(ui.Label({
  value: '⚡ WeatherSense: City Forecast Tool',
  style: { 
    fontSize: '22px', 
    fontWeight: 'bold', 
    color: '#ecf0f1',  // Lighter text color for contrast
    margin: '10px 5px',
    backgroundColor: '#34495e', 
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  }
}));

introPanel.add(ui.Label(
  '\nProject Overview:\n\nThis tool is designed to explore weather forecasts and predictions across major cities in Asia. The following data is available:\n\n' +
  '• Temperature: Current temperature data and predictions for the next 7 days.\n' +
  '• Rainfall: Current rainfall data and predictions for the next 7 days.\n' +
  '• Real-Time Weather: Get live weather data for cities selected from the list.\n\n' +
  'Use the dropdowns and map to explore different scenarios and generate forecasts based on your selected city.', { 
    margin: '0 5px 20px 5px', 
    color: '#ecf0f1',  // Lighter text color for better contrast
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  }
));

introPanel.add(ui.Label(
  'Instructions:\n\n• Use the dropdowns on the left panel to set:\n  - Select a city to view its current weather and forecasts.\n  - Choose between Temperature or Rainfall heatmap.\n\n• Click on the map to view real-time weather data for any location.\n\nClick OK to start!'
,{ 
    margin: '0 5px 20px 5px', 
    color: '#ecf0f1',  // Lighter text color for better contrast
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  }));

introPanel.add(ui.Label('Project by: Syeda Alishba Zaidi & Huzaifa Ahmed Khan',{ 
    margin: '0 5px 20px 5px', 
    color: '#ecf0f1',  // Lighter text color for better contrast
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  }));

// OK button to close the intro panel
var okButton = ui.Button({
  label: 'OK, got it!',
  style: { 
    margin: '0 5px 20px 5px',  // Adjusting the margin for proper spacing
    color: '#34495e',  // Lighter text color for better contrast
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  },
  onClick: function() {
    introPanel.style().set('shown', false); // Hide the intro panel when OK is clicked
  }
});
introPanel.add(okButton);

// Add the "Show Instructions" button to the main panel
var showInstructionsBtn = ui.Button({
  label: 'Show Instructions',
  style: { 
    margin: '0 5px 20px 5px',  // Adjusting the margin for proper spacing
    color: '#34495e',  // Lighter text color for better contrast
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Adding padding to give space around the text
    borderRadius: '8px'  // Rounded corners for the background
  },
  onClick: function() {
    introPanel.style().set('shown', true);  // Show the intro panel
  }
});

panel.add(showInstructionsBtn);

// Add the intro panel to the root UI
ui.root.add(introPanel);

// Color legend panel (showing text with corresponding colors)
var colorPanel = ui.Panel({
  layout: ui.Panel.Layout.Flow('vertical'),
  style: {
    position: 'bottom-left',
    width: '200px',
    padding: '10px',
    backgroundColor: '#34495e',  // Dark background for the color panel
    borderRadius: '8px'  // Rounded corners for the background
  }
});

// Temperature Heatmap Legend
colorPanel.add(ui.Label('Temperature Heatmap Color Legend:', {
  fontWeight: 'bold',
  fontSize: '14px',
  color: '#ecf0f1',  // Lighter text color for better contrast
  backgroundColor: '#34495e',  // Dark background color for the label
  padding: '8px',  // Adding padding to give space around the text
  borderRadius: '8px'  // Rounded corners for the background
}));

colorPanel.add(ui.Label({
  value: 'Very Cold (Blue): Temperature < 0°C',
  style: {backgroundColor: '#0000ff', padding: '5px', color: 'white', margin: '2px'}
}));

colorPanel.add(ui.Label({
  value: 'Cold (Light Blue): 0°C ≤ Temperature < 10°C',
  style: {backgroundColor: '#4e92f9', padding: '5px', color: 'white', margin: '2px'}
}));

colorPanel.add(ui.Label({
  value: 'Mild (Yellow-Green): 10°C ≤ Temperature < 20°C',
  style: {backgroundColor: '#c9ed3a', padding: '5px', color: 'black', margin: '2px'}
}));

colorPanel.add(ui.Label({
  value: 'Warm (Orange): 20°C ≤ Temperature < 30°C',
  style: {backgroundColor: '#ff9e00', padding: '5px', color: 'black', margin: '2px'}
}));

colorPanel.add(ui.Label({
  value: 'Hot (Red): Temperature ≥ 30°C',
  style: {backgroundColor: '#ff0000', padding: '5px', color: 'white', margin: '2px'}
}));

// Rainfall Heatmap Legend (Below the Temperature Legend)
colorPanel.add(ui.Label('Rainfall Heatmap Color Legend:', {
  fontWeight: 'bold',
  fontSize: '14px',
  color: '#ecf0f1',  // Lighter text color for better contrast
  backgroundColor: '#34495e',  // Dark background color for the label
  padding: '8px',  // Adding padding to give space around the text
  borderRadius: '8px'  // Rounded corners for the background
}));

colorPanel.add(ui.Label({
  value: 'No Rain (White): Rainfall < 0 inches',
  style: {backgroundColor: '#ffffff', padding: '5px', color: 'black', margin: '2px'}
}));

colorPanel.add(ui.Label({
  value: 'Light Rain (Light Blue): 0 ≤ Rainfall < 0.5 inches',
  style: {backgroundColor: '#add8e6', padding: '5px', color: 'black', margin: '2px'}
}));

colorPanel.add(ui.Label({
  value: 'Moderate Rain (Blue): 0.5 ≤ Rainfall < 1 inch',
  style: {backgroundColor: '#0000ff', padding: '5px', color: 'white', margin: '2px'}
}));

colorPanel.add(ui.Label({
  value: 'Heavy Rain (Dark Blue): Rainfall ≥ 1 inch',
  style: {backgroundColor: '#00008b', padding: '5px', color: 'white', margin: '2px'}
}));

// Add the color legend to the UI
ui.root.add(colorPanel);


// ------------------- TOGGLE LAYERS ------------------- //
var layerSelector = ui.Select({
  items: ['Temperature Heatmap', 'Rainfall Heatmap'],
  value: 'Temperature Heatmap',
  style: { 
    margin: '10px 0px',  // Ensure proper spacing between components
    color: '#34495e',  // Light text color for readability
    fontSize: '16px',  // Font size for better readability
    backgroundColor: '#34495e',  // Dark background for dropdowns
    padding: '12px',  // Add padding to make the dropdown larger
    borderRadius: '8px',  // Rounded corners to make the dropdown look modern
    border: 'none',  // No border for cleaner look
    width: '100%',  // Full width for the dropdown
    fontFamily: 'Roboto, sans-serif',  // Consistent font for dropdowns
  },
  onChange: function(value) {
    // Reset the layers
    Map.layers().reset();

    if (citySelector.getValue() === 'Asia (Full Map)') {
      // If "Asia (Full Map)" is selected, show the full Asia map with the selected heatmap
      if (value === 'Temperature Heatmap') {
        Map.addLayer(tempCelsius.clip(asiaRegion), tempVis, 'Asia Temperature Heatmap');
      } else {
        var rainVis = {
          min: 0,
          max: 2,
          palette: ['white', 'lightblue', 'blue']
        };
        Map.addLayer(rainfallInches.clip(asiaRegion), rainVis, 'Asia Rainfall Heatmap');
      }

      Map.addLayer(cityWeather, { color: 'blue' }, 'City Markers');
    } else {
      // If a city is selected, stay focused on that city
      var selectedCity = cities.filter(function(city) {
        return city.name === citySelector.getValue();
      })[0];

      var cityPoint = ee.Geometry.Point(selectedCity.coords);
      var countryRegion = cityPoint.buffer(500000); // Approximate country-level extent

      // Remove the previous map layers
      Map.layers().remove(Map.layers().get(0));  // Remove previous heatmap
      Map.layers().remove(Map.layers().get(0));  // Remove previous city marker layer

      // Add the selected heatmap layer for the city
      if (value === 'Temperature Heatmap') {
        var focusedLayer = ui.Map.Layer(tempCelsius.clip(countryRegion), tempVis, selectedCity.name + ' Temperature Heatmap');
        Map.layers().add(focusedLayer);
      } else {
        var rainVisi = {
          min: 0,
          max: 2,
          palette: ['white', 'lightblue', 'blue']
        };
        var focusedRainLayer = ui.Map.Layer(rainfallInches.clip(countryRegion), rainVisi, selectedCity.name + ' Rainfall Heatmap');
        Map.layers().add(focusedRainLayer);
      }

      // Add city marker with green color
      var focusedCityMarker = ui.Map.Layer(cityPoint, { color: 'green' }, selectedCity.name + ' (Selected)');
      Map.layers().add(focusedCityMarker);

      // Center map on the selected city's region
      Map.centerObject(countryRegion, 5); // Adjust zoom level
    }
  }
});
panel.add(ui.Label({
  value: '🗺️ Select Map Type:',
  style: { 
    fontSize: '16px',  // Font size for better readability
    fontWeight: 'bold',  // Bold font for emphasis
    color: '#ecf0f1',  // Lighter text color for contrast
    margin: '10px 0px',  // Adjusting the margin for spacing
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Padding for space around the text
    borderRadius: '8px'  // Rounded corners for the label background
  }
}));
panel.add(layerSelector);

// ------------------- CITY DROPDOWN ------------------- //
var cityNames = ['Asia (Full Map)'].concat(cities.map(function(c) { return c.name; }));

var citySelector = ui.Select({
  items: cityNames,
  value: 'Asia (Full Map)', 
  placeholder: 'Select a City',
  style: { 
    margin: '10px 0px',  // Ensure proper spacing between components
    color: '#34495e',  // Light text color for readability
    fontSize: '16px',  // Font size for better readability
    backgroundColor: '#34495e',  // Dark background for dropdowns
    padding: '12px',  // Add padding to make the dropdown larger
    borderRadius: '8px',  // Rounded corners to make the dropdown look modern
    border: 'none',  // No border for cleaner look
    width: '100%',  // Full width for the dropdown
    fontFamily: 'Roboto, sans-serif',  // Consistent font for dropdowns
  }
});

panel.add(ui.Label({
  value: '🏙️ Choose a City for Forecast:',
  style: { 
    fontSize: '16px',  // Font size for readability
    fontWeight: 'bold',  // Bold font for emphasis
    color: '#ecf0f1',  // Lighter text color for contrast
    margin: '10px 0px',  // Adjusting the margin for spacing
    backgroundColor: '#34495e',  // Slightly lighter dark color for the background
    padding: '8px',  // Padding for space around the text
    borderRadius: '8px'  // Rounded corners for the label background
  }
}));
panel.add(citySelector);

// ------------------- CITY SELECTION HANDLING ------------------- //
citySelector.onChange(function(cityName) {
  // Clear previous layers
  Map.layers().reset(); // Reset map layers

  // Handle full Asia map case
  if (cityName === 'Asia (Full Map)') {
    // Reset map to default view
    Map.setCenter(90, 30, 3);

    // Add the selected map type for Asia
    var mapType = layerSelector.getValue();
    if (mapType === 'Temperature Heatmap') {
      Map.addLayer(tempCelsius.clip(asiaRegion), tempVis, 'Asia Temperature Heatmap');
    } else {
      var rainVis = {
        min: 0,
        max: 2,
        palette: ['white', 'lightblue', 'blue']
      };
      Map.addLayer(rainfallInches.clip(asiaRegion), rainVis, 'Asia Rainfall Heatmap');
    }

    Map.addLayer(cityWeather, { color: 'blue' }, 'City Markers');
  } else {
    // Find selected city
    var selectedCity = cities.filter(function(city) {
      return city.name === cityName;
    })[0];

    if (selectedCity) {
      var cityPoint = ee.Geometry.Point(selectedCity.coords);
      var countryRegion = cityPoint.buffer(500000); // Approximate country-level extent

      // Remove any previous layers before adding the city-specific map
      Map.layers().remove(Map.layers().get(0));  // Remove previous heatmap
      Map.layers().remove(Map.layers().get(0));  // Remove previous city marker layer

      // Get the current map type and display the relevant heatmap for the city
      var mapTypee = layerSelector.getValue();
      if (mapTypee === 'Temperature Heatmap') {
        var focusedLayer = ui.Map.Layer(tempCelsius.clip(countryRegion), tempVis, selectedCity.name + ' Temperature Heatmap');
        Map.layers().add(focusedLayer);
      } else {
        var rainVisi = {
          min: 0,
          max: 2,
          palette: ['white', 'lightblue', 'blue']
        };
        var focusedRainLayer = ui.Map.Layer(rainfallInches.clip(countryRegion), rainVisi, selectedCity.name + ' Rainfall Heatmap');
        Map.layers().add(focusedRainLayer);
      }

      // Add city marker with green color
      var focusedCityMarker = ui.Map.Layer(cityPoint, { color: 'green' }, selectedCity.name + ' (Selected)');
      Map.layers().add(focusedCityMarker);

      // Center map on the selected city's region
      Map.centerObject(countryRegion, 5); // Adjust zoom level
    }
  }
});

// ------------------- FORECAST DISPLAY ------------------- //
var forecastPanel = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    fontWeight: 'bold',
    fontSize: '12px',
    color: '#34495e',
    margin: '10px 0',
    backgroundColor: '#34495e',
    padding: '8px',
    borderRadius: '8px'
  }
});
panel.add(forecastPanel);

// ------------------- HANDLE CITY SELECTION ------------------- //
var cityForecastDict = {};

futurePredictions.evaluate(function(predData) {
  predData.features.forEach(function(f) {
    var props = f.properties;
    var city = props.city;

    if (!cityForecastDict[city]) {
      cityForecastDict[city] = [];
    }

    cityForecastDict[city].push({
      date: props.date,
      temp: props.predicted_temp_C,
      rain: props.predicted_rainfall_inches
    });
  });
});

// Update forecast panel on city selection
citySelector.onChange(function(cityName) {
  forecastPanel.clear();

  var forecastList = cityForecastDict[cityName];
  if (forecastList && forecastList.length > 0) {
    forecastPanel.add(ui.Label({
      value: '📅 7-Day Forecast for ' + cityName,
      style: {
        fontWeight: 'bold',
        fontSize: '12px',
        color: '#ecf0f1',
        margin: '10px 0',
        backgroundColor: '#34495e',
        padding: '8px',
        borderRadius: '8px'
      }
    }));

    forecastList.forEach(function(day) {
      var line = '📆 ' + day.date +
                 ' | 🌡️ ' + day.temp.toFixed(2) + '°C' +
                 ' | 🌧️ ' + day.rain.toFixed(2) + ' in';
      forecastPanel.add(ui.Label({ value: line, style: {
        fontWeight: 'bold',
        fontSize: '12px',
        color: '#ecf0f1',
        margin: '10px 0',
        backgroundColor: '#34495e',
        padding: '8px',
        borderRadius: '8px'
      } }));
    });
  } else {
    forecastPanel.add(ui.Label('⚠️ No forecast data available.'));
  }
});

// ------------------- MAP CLICK FUNCTIONALITY ------------------- //
var clickedPointLayer;

function showTemp(clickedPoint) {
  var coords = [clickedPoint.lon, clickedPoint.lat];
  var point = ee.Geometry.Point(coords);

  var weatherData = latestImage.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: point,
    scale: 1000
  });

  var tempKelvin = ee.Number(weatherData.get('mean_2m_air_temperature'));
  var tempCelsius = tempKelvin.subtract(273.15);

  tempCelsius.evaluate(function(result) {
    if (result !== null) {
      if (clickedPointLayer) Map.layers().remove(clickedPointLayer);
      clickedPointLayer = ui.Map.Layer(point, { color: 'red' }, 'Clicked Location');
      Map.layers().add(clickedPointLayer);

      forecastPanel.clear();
      forecastPanel.add(ui.Label({
        value: '🧭 Clicked Location: (' + coords[1].toFixed(4) + ', ' + coords[0].toFixed(4) + ')',
        style: {
        fontWeight: 'bold',
        fontSize: '12px',
        color: '#ecf0f1',
        margin: '10px 0',
        backgroundColor: '#34495e',
        padding: '8px',
        borderRadius: '8px'
      }
      }));
      forecastPanel.add(ui.Label({
        value: '🌡️ Current Temperature: ' + result.toFixed(2) + '°C',
        style: {
        fontWeight: 'bold',
        fontSize: '12px',
        color: '#ecf0f1',
        margin: '10px 0',
        backgroundColor: '#34495e',
        padding: '8px',
        borderRadius: '8px'
      }
      }));
    } else {
      forecastPanel.clear();
      forecastPanel.add(ui.Label('⚠️ Temperature data not available at this location.'));
    }
  });
}

Map.onClick(showTemp);

// ------------------- DEFAULT VIEW ------------------- //
Map.setCenter(90, 30, 3);
//Map.addLayer(tempCelsius.clip(asiaRegion), tempVis, 'Asia Temperature Heatmap');
Map.addLayer(cityWeather, { color: 'blue' }, 'City Markers');
