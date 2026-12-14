import { ITEM_RULES, resolveDistrictInfo } from '../constants/coverageData';

export interface ParcelQuoteInput {
  pickupDistrict: string;
  deliveryDistrict: string;
  weight: number;
}

export interface ParcelDeliveryQuote {
  pickupDistrict: string;
  deliveryDistrict: string;
  deliveryDivision: string;
  estimatedDelivery: string;
  weight: number;
  includedWeightKg: number;
  extraWeightKg: number;
  baseFee: number;
  extraFee: number;
  totalFee: number;
}

export const calculateParcelDeliveryFee = ({
  pickupDistrict: pickupInput,
  deliveryDistrict: deliveryInput,
  weight,
}: ParcelQuoteInput): ParcelDeliveryQuote => {
  if (!Number.isFinite(weight) || weight < 0.1 || weight > ITEM_RULES.maxWeightKg) {
    throw new Error(`Weight must be between 0.1 kg and ${ITEM_RULES.maxWeightKg} kg.`);
  }

  const pickup = resolveDistrictInfo(pickupInput);
  const delivery = resolveDistrictInfo(deliveryInput);

  if (!pickup || !delivery) {
    throw new Error('Pickup and delivery must be supported, unambiguous districts.');
  }

  const isSameDistrict = pickup.district === delivery.district;
  const baseFee = isSameDistrict
    ? ITEM_RULES.sameDistrictBaseFee
    : ITEM_RULES.interDistrictBaseFee;
  const extraWeightKg = Math.max(
    0,
    Math.ceil(weight - ITEM_RULES.includedWeightKg),
  );
  const extraFee = extraWeightKg * ITEM_RULES.extraPerKgFee;

  return {
    pickupDistrict: pickup.district,
    deliveryDistrict: delivery.district,
    deliveryDivision: delivery.division,
    estimatedDelivery: isSameDistrict
      ? '24 Hours (Same District)'
      : delivery.deliveryTime,
    weight,
    includedWeightKg: ITEM_RULES.includedWeightKg,
    extraWeightKg,
    baseFee,
    extraFee,
    totalFee: baseFee + extraFee,
  };
};