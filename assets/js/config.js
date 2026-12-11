const isLocal =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  window.location.hostname === '' ||
  window.location.protocol === 'file:';

window.STOCKLY_CONFIG = {
  API_BASE_URL: isLocal
    ? 'http://localhost:3065/api'
    : 'https://api-stockly.seteumdev.com.br/api'
};