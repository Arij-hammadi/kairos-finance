/** Response of every service's health endpoint (used by Docker healthchecks and monitoring). */
export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
}
