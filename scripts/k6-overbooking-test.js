import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

/**
 * ----------------------------------------------------------------------------
 * k6 Concurrency & Anti-Overbooking Stress Test
 * Hotel PMS - Multi-Tenant Distributed Architecture
 * ----------------------------------------------------------------------------
 * Scenario: 100 concurrent virtual users attempting to book the EXACT SAME
 * physical room ('room-101') for the exact same stay dates (2026-12-01 to 2026-12-05).
 *
 * Expected Result:
 * - Exactly 1 request acquires the Redis 7 atomic lock and returns HTTP 201 Created.
 * - Exactly 99 requests are rejected with HTTP 409 Conflict (Lock collision or DB constraint).
 * - Zero double bookings occur in PostgreSQL.
 * ----------------------------------------------------------------------------
 */

// Custom Metrics
export const successfulBookings = new Counter('successful_bookings');
export const rejectedConflicts = new Counter('rejected_conflicts');
export const unexpectedErrors = new Counter('unexpected_errors');
export const lockAcquisitionDuration = new Trend('lock_acquisition_duration_ms');

export const options = {
  scenarios: {
    anti_overbooking_collision: {
      executor: 'shared-iterations',
      vus: 50, // 50 concurrent virtual users
      iterations: 100, // Exactly 100 total reservation attempts
      maxDuration: '30s',
    },
  },
  thresholds: {
    // Exact atomic lock invariant
    successful_bookings: ['count===1'],
    rejected_conflicts: ['count===99'],
    unexpected_errors: ['count===0'],
    http_req_duration: ['p(95)<400'], // 95% of responses within 400ms
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:3001/api/v1';
const HOTEL_ID = __ENV.HOTEL_ID || 'HSH-01';
const TARGET_ROOM_ID = __ENV.ROOM_ID || 'room-101';
const CHECK_IN = '2026-12-01';
const CHECK_OUT = '2026-12-05';

export default function () {
  const vuId = __VU;
  const iterId = __ITER;

  const url = `${BASE_URL}/bookings`;
  const payload = JSON.stringify({
    roomId: TARGET_ROOM_ID,
    checkInDate: CHECK_IN,
    checkOutDate: CHECK_OUT,
    firstName: `ConcurrentGuest_${vuId}`,
    lastName: `Iteration_${iterId}`,
    email: `concurrent_${vuId}_${iterId}@test-traveler.com`,
    phone: `+5190000${String(iterId).padStart(4, '0')}`,
    documentType: 'PASSPORT',
    documentNumber: `PAS${String(iterId).padStart(8, '0')}`,
    isForeigner: true,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'X-Hotel-ID': HOTEL_ID,
    },
    timeout: '10s',
  };

  const startTime = Date.now();
  const res = http.post(url, payload, params);
  const duration = Date.now() - startTime;
  lockAcquisitionDuration.add(duration);

  // Evaluate responses
  if (res.status === 201) {
    successfulBookings.add(1);
    check(res, {
      'Atomic booking created (HTTP 201)': (r) => r.status === 201,
      'Response has booking code': (r) => r.json('bookingCode') !== undefined,
    });
    console.log(`[k6 WINNER] VU ${vuId} iteration ${iterId} successfully secured lock on room ${TARGET_ROOM_ID}! Code: ${res.json('bookingCode')}`);
  } else if (res.status === 409) {
    rejectedConflicts.add(1);
    check(res, {
      'Overbooking prevented with HTTP 409 Conflict': (r) => r.status === 409,
    });
  } else {
    unexpectedErrors.add(1);
    console.error(`[k6 UNEXPECTED ERROR] VU ${vuId} got HTTP ${res.status}: ${res.body}`);
  }

  // Very small jitter to simulate burst concurrency
  sleep(0.01);
}

export function handleSummary(data) {
  const successCount = data.metrics.successful_bookings ? data.metrics.successful_bookings.values.count : 0;
  const conflictCount = data.metrics.rejected_conflicts ? data.metrics.rejected_conflicts.values.count : 0;
  const errorCount = data.metrics.unexpected_errors ? data.metrics.unexpected_errors.values.count : 0;

  console.log('\n======================================================');
  console.log('       HOTEL PMS ANTI-OVERBOOKING TEST SUMMARY        ');
  console.log('======================================================');
  console.log(` Total Concurrent Attempts: 100`);
  console.log(` Successful Bookings:       ${successCount} (Target: 1)`);
  console.log(` Rejected Overbookings:     ${conflictCount} (Target: 99)`);
  console.log(` Unexpected Errors:         ${errorCount} (Target: 0)`);
  console.log(` Status:                    ${successCount === 1 && conflictCount === 99 ? 'PASSED (STRICT ATOMICITY VERIFIED)' : 'FAILED'}`);
  console.log('======================================================\n');

  return {
    stdout: JSON.stringify({
      status: successCount === 1 && conflictCount === 99 ? 'PASSED' : 'CHECK_RESULTS',
      metrics: {
        success: successCount,
        conflicts: conflictCount,
        errors: errorCount,
      },
    }),
  };
}
