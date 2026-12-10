const isLocal =
  location.protocol === 'file:' ||
  location.hostname === 'localhost' ||
  location.hostname === '127.0.0.1' ||
  location.hostname === '';

window.STOCKLY_CONFIG = {
  API_BASE_URL: 'https://api-stockly.seteumdev.com.br/api'
};