import { type City, reportFailure, startMap } from "./map";

// Name, longitude, latitude.
const CITIES: readonly City[] = [
	["New York", -74.006, 40.713],
	["Los Angeles", -118.243, 34.052],
	["Chicago", -87.63, 41.878],
	["Houston", -95.369, 29.76],
	["Phoenix", -112.074, 33.448],
	["Philadelphia", -75.165, 39.953],
	["San Antonio", -98.494, 29.424],
	["San Diego", -117.161, 32.716],
	["Dallas", -96.797, 32.777],
	["San Francisco", -122.419, 37.775],
	["Seattle", -122.332, 47.606],
	["Denver", -104.99, 39.739],
	["Washington", -77.037, 38.907],
	["Boston", -71.059, 42.36],
	["Nashville", -86.781, 36.163],
	["Detroit", -83.046, 42.331],
	["Portland, Oregon", -122.676, 45.523],
	["Las Vegas", -115.14, 36.17],
	["Memphis", -90.049, 35.149],
	["Atlanta", -84.388, 33.749],
	["Miami", -80.192, 25.762],
	["Minneapolis", -93.265, 44.978],
	["New Orleans", -90.072, 29.951],
	["Kansas City", -94.579, 39.1],
	["Salt Lake City", -111.891, 40.761],
	["St. Louis", -90.199, 38.627],
	["Albuquerque", -106.65, 35.084],
	["Boise", -116.202, 43.615],
	["Billings", -108.501, 45.783],
	["El Paso", -106.485, 31.762],
	["Omaha", -95.934, 41.257],
	["Charlotte", -80.843, 35.227],
	["Pittsburgh", -79.996, 40.441],
	["Cleveland", -81.694, 41.499],
	["Buffalo", -78.878, 42.886],
	["Fargo", -96.789, 46.877],
];

// One per colour index of a state; see the build script.

startMap({
	region: "usa",
	unit: { name: "miles", short: "mi", km: 1.609344 },
	shield: "us",
	cities: CITIES,
	nameRoad: (roadClass, number) =>
		roadClass === 2 ? `US ${number}` : `Route ${number}`,
}).catch(reportFailure);
