import app from '../app';
import request from 'supertest';
import { calculateParcelDeliveryFee } from '../app/utils/calculatePrice';

describe('Security & Role-Based Authorization Tests', () => {
  it('should block unauthenticated requests to admin routes', async () => {
    const res = await request(app).get('/api/v1/admin/users');
    expect(res.status).toBe(401);
  });

  it('should block unauthenticated requests to rider earnings', async () => {
    const res = await request(app).get('/api/v1/rider/profile-earnings');
    expect(res.status).toBe(401);
  });

  it('should block unauthenticated customer history requests', async () => {
    const res = await request(app).get('/api/v1/users/my-payments');
    expect(res.status).toBe(401);
  });

  it('should block malformed bearer tokens before reaching protected handlers', async () => {
    const res = await request(app)
      .get('/api/v1/payments/parcel-id')
      .set('Authorization', 'Bearer invalid-token');
    expect(res.status).toBe(401);
  });
});

describe('Parcel pricing rules', () => {
  it('does not add an overweight charge up to 3 kg', () => {
    expect(calculateParcelDeliveryFee({
      pickupDistrict: 'Dhaka',
      deliveryDistrict: 'Dhaka',
      weight: 3,
    })).toMatchObject({
      baseFee: 80,
      extraFee: 0,
      totalFee: 80,
    });
  });

  it('adds 20 BDT for every started kg above 3 kg', () => {
    expect(calculateParcelDeliveryFee({
      pickupDistrict: 'Dhaka',
      deliveryDistrict: 'Dhaka',
      weight: 3.1,
    }).totalFee).toBe(100);
    expect(calculateParcelDeliveryFee({
      pickupDistrict: 'Dhaka',
      deliveryDistrict: 'Dhaka',
      weight: 5,
    }).totalFee).toBe(120);
  });

  it('resolves known aliases within a full address and calculates inter-district delivery', () => {
    const quote = calculateParcelDeliveryFee({
      pickupDistrict: 'Barishal Sadar',
      deliveryDistrict: 'razshahi',
      weight: 10,
    });

    expect(quote).toMatchObject({
      pickupDistrict: 'Barishal',
      deliveryDistrict: 'Rajshahi',
      deliveryDivision: 'Rajshahi Division',
      estimatedDelivery: '48 Hours',
      baseFee: 120,
      extraWeightKg: 7,
      extraFee: 140,
      totalFee: 260,
    });
  });

  it('rejects unsupported, ambiguous districts and weights outside the configured limit', () => {
    expect(() => calculateParcelDeliveryFee({
      pickupDistrict: 'Not a district',
      deliveryDistrict: 'Dhaka',
      weight: 1,
    })).toThrow('supported, unambiguous districts');
    expect(() => calculateParcelDeliveryFee({
      pickupDistrict: 'Dhaka and Rajshahi',
      deliveryDistrict: 'Dhaka',
      weight: 1,
    })).toThrow('supported, unambiguous districts');
    expect(() => calculateParcelDeliveryFee({
      pickupDistrict: 'Dhaka',
      deliveryDistrict: 'Dhaka',
      weight: 50.1,
    })).toThrow('between 0.1 kg and 50 kg');
  });
});