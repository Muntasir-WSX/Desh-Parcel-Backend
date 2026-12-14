import { PrismaClient, ParcelStatus } from '@prisma/client';
import { cloudinaryUpload } from '../../config/cloudinary';
import {
  calculateParcelDeliveryFee,
  type ParcelDeliveryQuote,
} from '../../utils/calculatePrice';
import {
  findProhibitedItemCategory,
  resolveDistrictInfo,
} from '../../constants/coverageData';
import { sendNotificationEmail } from '../../utils/sendEmail';

const prisma = new PrismaClient();

interface CreateParcelPayload {
  receiverName: string;
  receiverPhone: string;
  pickupAddress: string;
  deliveryAddress: string;
  pickupDistrict?: string;
  deliveryDistrict?: string;
  weight: number | string;
  category: string;
  parcelImage?: string;
}

interface UpdateParcelPayload {
  receiverName?: string;
  receiverPhone?: string;
  pickupAddress?: string;
  deliveryAddress?: string;
  pickupDistrict?: string;
  deliveryDistrict?: string;
  weight?: number | string;
  category?: string;
}

const resolveParcelLocation = (
  address: string,
  districtInput: string | undefined,
  fieldName: string,
) => {
  const addressDistrict = resolveDistrictInfo(address);
  const suppliedDistrict = districtInput
    ? resolveDistrictInfo(districtInput)
    : null;

  if (districtInput && !suppliedDistrict) {
    throw new Error(`${fieldName} is not a supported district.`);
  }
  if (
    addressDistrict &&
    suppliedDistrict &&
    addressDistrict.district !== suppliedDistrict.district
  ) {
    throw new Error(`${fieldName} does not match the district in its address.`);
  }

  const district = suppliedDistrict || addressDistrict;
  if (!district) {
    throw new Error(
      `${fieldName} could not be identified. Include one supported district in the address.`,
    );
  }

  return {
    district: district.district,
    address: addressDistrict
      ? address
      : `${address.trim()}, ${district.district}`,
  };
};

const createParcelIntoDB = async (
  userId: string,
  payload: CreateParcelPayload,
  file?: Express.Multer.File
) => {
  const {
    receiverName,
    receiverPhone,
    pickupAddress,
    deliveryAddress,
    pickupDistrict: pickupDistrictInput,
    deliveryDistrict: deliveryDistrictInput,
    weight,
    category,
  } = payload;
  const normalizedWeight = Number(weight);
  const prohibitedItem = findProhibitedItemCategory(category);
  if (prohibitedItem) {
    throw new Error(`This parcel category is prohibited: ${prohibitedItem}.`);
  }

  const pickupLocation = resolveParcelLocation(
    pickupAddress,
    pickupDistrictInput,
    'Pickup district',
  );
  const deliveryLocation = resolveParcelLocation(
    deliveryAddress,
    deliveryDistrictInput,
    'Delivery district',
  );

  const trackingId = 'DP-' + Math.floor(100000 + Math.random() * 900000);
  let parcelImage = payload.parcelImage;

  if (file) {
    const uploadResult: any = await new Promise((resolve, reject) => {
      const uploadStream = cloudinaryUpload.uploader.upload_stream(
        { folder: 'desh-parcel/parcels' },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      uploadStream.end(file.buffer);
    });

    parcelImage = uploadResult.secure_url;
  }


  const deliveryQuote = calculateParcelDeliveryFee({
    pickupDistrict: pickupLocation.district,
    deliveryDistrict: deliveryLocation.district,
    weight: normalizedWeight,
  });

  const result = await prisma.$transaction(async (tx) => {
    const newParcel = await tx.parcel.create({
      data: {
        trackingId,
        senderId: userId,
        receiverName,
        receiverPhone,
        pickupAddress: pickupLocation.address,
        deliveryAddress: deliveryLocation.address,
        weight: normalizedWeight,
        category,
        parcelImage,
        status: 'PENDING', // অ্যাডমিন অ্যাপ্রুভালের পূর্বে পেন্ড থাকবে
      },
    });


    await tx.payment.create({
      data: {
        parcelId: newParcel.id,
        amount: deliveryQuote.totalFee,
        gateway: 'BKASH',
        status: 'PENDING',
      },
    });


    await tx.trackingLog.create({
      data: {
        parcelId: newParcel.id,
        status: 'PENDING',
        note: 'Parcel created successfully and waiting for payment & admin approval.',
      },
    });

    return {
      ...newParcel,
      calculatedDeliveryFee: deliveryQuote.totalFee,
      deliveryQuote,
    };
  });

  const sender = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true },
  });

  if (sender) {
    const trackingUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/track/${result.trackingId}`;
    try {
      await sendNotificationEmail({
        to: sender.email,
        userName: sender.name,
        subject: 'Your parcel is pending - DeshParcel',
        title: 'Parcel Created Successfully',
        message: `Your parcel with tracking ID ${result.trackingId} has been created and is waiting for payment and admin approval. Delivery fee: ৳${deliveryQuote.totalFee} BDT.`,
        actionText: 'Track Parcel',
        actionUrl: trackingUrl,
      });
    } catch (error) {
      console.error('Pending parcel email could not be sent:', error);
    }
  }

  return result;
    };

const getAllParcelsFromDB = async (query: any, userId: string, role: string) => {
  const { page = 1, limit = 10, status, search, sortBy = 'createdAt', sortOrder = 'desc' } = query;
  const skip = (Number(page) - 1) * Number(limit);

  const andConditions: any[] = [{ deletedAt: null }];

  if (role === 'CUSTOMER') {
    andConditions.push({ senderId: userId });
  }

  if (status) {
    andConditions.push({ status });
  }

  if (search) {
    andConditions.push({
      OR: [
        { trackingId: { contains: search, mode: 'insensitive' } },
        { receiverName: { contains: search, mode: 'insensitive' } },
        { receiverPhone: { contains: search, mode: 'insensitive' } },
      ],
    });
  }

  const parcels = await prisma.parcel.findMany({
    where: { AND: andConditions },
    skip: Number(skip),
    take: Number(limit),
    orderBy: { [sortBy]: sortOrder },
    include: { sender: { select: { name: true, email: true, phone: true } }, rider: { select: { name: true, phone: true } } },
  });

  const total = await prisma.parcel.count({ where: { AND: andConditions } });

  return {
    meta: { page: Number(page), limit: Number(limit), total },
    data: parcels,
  };
};

const getParcelByIdFromDB = async (id: string, userId: string, role: string) => {
  const parcel = await prisma.parcel.findUnique({
    where: { id, deletedAt: null },
    include: { sender: true, rider: true, trackingLogs: true, payment: true },
  });

  if (!parcel || (role === 'CUSTOMER' && parcel.senderId !== userId)) {
    throw new Error('Parcel not found!');
  }
  return parcel;
};

const updateParcelInDB = async (
  id: string,
  userId: string,
  role: string,
  payload: UpdateParcelPayload,
  file?: Express.Multer.File
) => {
  const parcel = await prisma.parcel.findUnique({
    where: { id, deletedAt: null },
    include: { payment: true },
  });
  if (!parcel || (role === 'CUSTOMER' && parcel.senderId !== userId)) {
    throw new Error('Parcel not found!');
  }

  if (parcel.status !== ParcelStatus.PENDING) {
    throw new Error('Can not update parcel once it is processed or picked up!');
  }

  if (payload.category !== undefined) {
    const prohibitedItem = findProhibitedItemCategory(payload.category);
    if (prohibitedItem) {
      throw new Error(`This parcel category is prohibited: ${prohibitedItem}.`);
    }
  }

  let parcelImage = parcel.parcelImage;

  
  if (file) {
    const uploadResult: any = await new Promise((resolve, reject) => {
      const uploadStream = cloudinaryUpload.uploader.upload_stream(
        { folder: 'desh-parcel/parcels' },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      uploadStream.end(file.buffer);
    });
    parcelImage = uploadResult.secure_url;
  }

  const pricingChanged = (
    payload.pickupAddress !== undefined ||
    payload.deliveryAddress !== undefined ||
    payload.pickupDistrict !== undefined ||
    payload.deliveryDistrict !== undefined ||
    payload.weight !== undefined
  );

  const normalizedWeight = payload.weight === undefined
    ? parcel.weight
    : Number(payload.weight);
  let deliveryQuote: ParcelDeliveryQuote | undefined;
  let pickupAddress = payload.pickupAddress ?? parcel.pickupAddress;
  let deliveryAddress = payload.deliveryAddress ?? parcel.deliveryAddress;

  if (pricingChanged) {
    const pickupLocation = resolveParcelLocation(
      pickupAddress,
      payload.pickupDistrict,
      'Pickup district',
    );
    const deliveryLocation = resolveParcelLocation(
      deliveryAddress,
      payload.deliveryDistrict,
      'Delivery district',
    );
    deliveryQuote = calculateParcelDeliveryFee({
      pickupDistrict: pickupLocation.district,
      deliveryDistrict: deliveryLocation.district,
      weight: normalizedWeight,
    });
    pickupAddress = pickupLocation.address;
    deliveryAddress = deliveryLocation.address;

    if (
      parcel.payment?.status === 'SUCCESS' &&
      parcel.payment.amount !== deliveryQuote.totalFee
    ) {
      throw new Error(
        'The parcel fee cannot be changed after payment has succeeded.',
      );
    }
  }

  const updatedParcel = await prisma.$transaction(async (tx) => {
    const updated = await tx.parcel.update({
      where: { id },
      data: {
        receiverName: payload.receiverName,
        receiverPhone: payload.receiverPhone,
        pickupAddress: pricingChanged ? pickupAddress : payload.pickupAddress,
        deliveryAddress: pricingChanged ? deliveryAddress : payload.deliveryAddress,
        category: payload.category,
        weight: payload.weight === undefined ? undefined : normalizedWeight,
        parcelImage,
      },
    });

    if (deliveryQuote && parcel.payment) {
      await tx.payment.update({
        where: { parcelId: id },
        data: { amount: deliveryQuote.totalFee },
      });
    }

    return updated;
  });
  return {
    ...updatedParcel,
    calculatedDeliveryFee: deliveryQuote?.totalFee ?? parcel.payment?.amount,
    ...(deliveryQuote ? { deliveryQuote } : {}),
  };
};

const getParcelTrackingByTrackingIdFromDB = async (trackingId: string) => {
  const parcel = await prisma.parcel.findUnique({
    where: { trackingId, deletedAt: null },
    select: {
      trackingId: true,
      status: true,
      receiverName: true,
      pickupAddress: true,
      deliveryAddress: true,
      createdAt: true,
      updatedAt: true,
      trackingLogs: {
        select: { status: true, note: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!parcel) throw new Error('Tracking ID not found!');
  return parcel;
};

const DeleteParcelFromDB = async (id: string, userId: string, role: string) => {
  const parcel = await prisma.parcel.findUnique({ where: { id, deletedAt: null } });
  if (!parcel || (role === 'CUSTOMER' && parcel.senderId !== userId)) {
    throw new Error('Parcel not found!');
  }

  const deletedParcel = await prisma.parcel.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  return deletedParcel;
};


const generateDeliveryOtp = async (parcelId: string) => {
  const otpCode = Math.floor(1000 + Math.random() * 9000).toString(); // ৪ ডিজিটের ওটিপি

  await prisma.parcel.update({
    where: { id: parcelId },
    data: { deliveryOtp: otpCode },
  });


  return otpCode;
};


const verifyAndDeliverParcel = async (riderId: string, parcelId: string, otpInput: string) => {
  const parcel = await prisma.parcel.findUnique({
    where: { id: parcelId, riderId, deletedAt: null },
  });

  if (!parcel) throw new Error('Parcel not found or not assigned to you!');
  if (parcel.deliveryOtp !== otpInput) {
    throw new Error('Invalid Delivery OTP! Please check with the receiver.');
  }

  const result = await prisma.$transaction(async (tx) => {

    const updatedParcel = await tx.parcel.update({
      where: { id: parcelId },
      data: { status: 'DELIVERED', deliveryOtp: null },
    });


    const commission = 20;
    await tx.riderProfile.update({
      where: { userId: riderId },
      data: { totalBalance: { increment: commission } },
    });

    await tx.trackingLog.create({
      data: {
        parcelId,
        status: 'DELIVERED',
        note: 'Parcel successfully delivered and verified with OTP.',
      },
    });

    return updatedParcel;
  });

  const fullParcel = await prisma.parcel.findUnique({
    where: { id: parcelId },
    include: { sender: { select: { name: true, email: true } } },
  });
  if (fullParcel?.sender) {
    void sendNotificationEmail({
      to: fullParcel.sender.email,
      userName: fullParcel.sender.name,
      subject: `Parcel Delivered Successfully (${fullParcel.trackingId})`,
      title: 'Your Shipment Has Been Delivered',
      message: `Your parcel with tracking ID ${fullParcel.trackingId} has been successfully delivered.`,
      actionText: 'View Details',
      actionUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/track/${fullParcel.trackingId}`,
    }).catch((error) => console.error('Parcel delivery email could not be sent:', error));
  }

  return result;
};



export const ParcelServices = {
  createParcelIntoDB,
  getAllParcelsFromDB,
  getParcelByIdFromDB,
  getParcelTrackingByTrackingIdFromDB,
  updateParcelInDB,
  DeleteParcelFromDB,
  generateDeliveryOtp,
  verifyAndDeliverParcel,
};