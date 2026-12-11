// United States states and cities catalog for Manrealestate and Logistics LLC

export const US_CITIES_BY_STATE = {
  'Alabama': ['Birmingham', 'Huntsville', 'Montgomery', 'Mobile'],
  'Alaska': ['Anchorage', 'Fairbanks', 'Juneau'],
  'Arizona': ['Phoenix', 'Tucson', 'Scottsdale', 'Mesa', 'Chandler'],
  'Arkansas': ['Little Rock', 'Fayetteville', 'Bentonville'],
  'California': ['Los Angeles', 'San Francisco', 'San Diego', 'Sacramento', 'San Jose', 'Irvine'],
  'Colorado': ['Denver', 'Colorado Springs', 'Aurora', 'Boulder'],
  'Connecticut': ['Hartford', 'Stamford', 'New Haven'],
  'Delaware': ['Wilmington', 'Dover', 'Newark'],
  'District of Columbia': ['Washington'],
  'Florida': ['Miami', 'Orlando', 'Tampa', 'Jacksonville', 'Fort Lauderdale', 'West Palm Beach'],
  'Georgia': ['Atlanta', 'Savannah', 'Alpharetta', 'Marietta', 'Augusta'],
  'Hawaii': ['Honolulu', 'Kapolei', 'Kailua'],
  'Idaho': ['Boise', 'Meridian', 'Idaho Falls'],
  'Illinois': ['Chicago', 'Naperville', 'Schaumburg', 'Aurora', 'Springfield'],
  'Indiana': ['Whitestown', 'Indianapolis', 'Carmel', 'Fishers', 'Zionsville', 'Noblesville', 'Fort Wayne', 'Bloomington', 'South Bend'],
  'Iowa': ['Des Moines', 'Cedar Rapids', 'Davenport'],
  'Kansas': ['Wichita', 'Overland Park', 'Kansas City', 'Topeka'],
  'Kentucky': ['Louisville', 'Lexington', 'Bowling Green', 'Covington'],
  'Louisiana': ['New Orleans', 'Baton Rouge', 'Shreveport', 'Lafayette'],
  'Maine': ['Portland', 'Bangor', 'Augusta'],
  'Maryland': ['Baltimore', 'Bethesda', 'Silver Spring', 'Annapolis', 'Rockville'],
  'Massachusetts': ['Boston', 'Cambridge', 'Worcester', 'Springfield'],
  'Michigan': ['Detroit', 'Grand Rapids', 'Ann Arbor', 'Lansing', 'Troy'],
  'Minnesota': ['Minneapolis', 'Saint Paul', 'Rochester', 'Bloomington'],
  'Mississippi': ['Jackson', 'Gulfport', 'Biloxi'],
  'Missouri': ['Kansas City', 'St. Louis', 'Springfield', 'Columbia'],
  'Montana': ['Billings', 'Missoula', 'Bozeman'],
  'Nebraska': ['Omaha', 'Lincoln', 'Bellevue'],
  'Nevada': ['Las Vegas', 'Henderson', 'Reno'],
  'New Hampshire': ['Manchester', 'Nashua', 'Concord'],
  'New Jersey': ['Newark', 'Jersey City', 'Hoboken', 'Princeton', 'Edison'],
  'New Mexico': ['Albuquerque', 'Santa Fe', 'Las Cruces'],
  'New York': ['New York City', 'Brooklyn', 'Buffalo', 'Rochester', 'Albany', 'White Plains'],
  'North Carolina': ['Charlotte', 'Raleigh', 'Durham', 'Greensboro', 'Asheville'],
  'North Dakota': ['Fargo', 'Bismarck', 'Grand Forks'],
  'Ohio': ['Columbus', 'Cincinnati', 'Cleveland', 'Dayton', 'Toledo', 'Dublin'],
  'Oklahoma': ['Oklahoma City', 'Tulsa', 'Norman'],
  'Oregon': ['Portland', 'Eugene', 'Salem', 'Bend'],
  'Pennsylvania': ['Philadelphia', 'Pittsburgh', 'Harrisburg', 'Allentown', 'King of Prussia'],
  'Rhode Island': ['Providence', 'Warwick', 'Newport'],
  'South Carolina': ['Charleston', 'Columbia', 'Greenville', 'Myrtle Beach'],
  'South Dakota': ['Sioux Falls', 'Rapid City'],
  'Tennessee': ['Nashville', 'Memphis', 'Knoxville', 'Chattanooga', 'Franklin'],
  'Texas': ['Dallas', 'Houston', 'Austin', 'San Antonio', 'Fort Worth', 'Plano', 'Irving'],
  'Utah': ['Salt Lake City', 'Provo', 'Sandy', 'Ogden'],
  'Vermont': ['Burlington', 'Montpelier'],
  'Virginia': ['Arlington', 'Richmond', 'Virginia Beach', 'Alexandria', 'Tysons', 'Norfolk'],
  'Washington': ['Seattle', 'Bellevue', 'Tacoma', 'Spokane', 'Redmond'],
  'West Virginia': ['Charleston', 'Morgantown', 'Huntington'],
  'Wisconsin': ['Milwaukee', 'Madison', 'Green Bay'],
  'Wyoming': ['Cheyenne', 'Casper', 'Jackson'],
};

export const US_STATES = Object.keys(US_CITIES_BY_STATE);

export const US_ALL_CITIES = Array.from(
  new Set(Object.values(US_CITIES_BY_STATE).flat())
).sort((a, b) => a.localeCompare(b));

// Priority states that currently have active company hubs/listings
export const PRIORITY_US_STATES = ['Indiana', 'Ohio', 'Illinois', 'Texas', 'Georgia'];

export function citiesForState(state, extraCities = []) {
  const base = state && US_CITIES_BY_STATE[state]
    ? [...US_CITIES_BY_STATE[state]]
    : [];
  const merged = new Set(base);
  for (const c of extraCities) {
    if (!c) continue;
    const cityName = typeof c === 'string' ? c : c.city;
    const cityState = typeof c === 'string' ? '' : (c.region || c.state || '');
    if (!cityName) continue;
    if (!state || !cityState || cityState.toLowerCase() === state.toLowerCase()) {
      merged.add(cityName);
    }
  }
  if (!state && merged.size === 0) {
    return ['Whitestown', 'Indianapolis', 'Carmel', 'Fishers', 'Columbus', 'Chicago', 'Dallas', 'Atlanta', ...US_ALL_CITIES];
  }
  return Array.from(merged);
}
