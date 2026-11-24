"use server";

import { defineAction } from "@/lib/access/define-action";

import { createCouponDefinition, createProductDefinition, setCouponActiveDefinition, setPriceDefinition, setProductActiveDefinition } from "./catalog";
import { startCheckoutDefinition } from "./checkout";
import { refundOrderDefinition } from "./refunds";
import { sandboxPayDefinition } from "./webhook";

/** PAY-01 to PAY-09. Every action goes through the shared access check (RBAC-01). */
export const startCheckout = defineAction(startCheckoutDefinition);
export const sandboxPay = defineAction(sandboxPayDefinition);
export const refundOrder = defineAction(refundOrderDefinition);
export const createProduct = defineAction(createProductDefinition);
export const setProductActive = defineAction(setProductActiveDefinition);
export const setPrice = defineAction(setPriceDefinition);
export const createCoupon = defineAction(createCouponDefinition);
export const setCouponActive = defineAction(setCouponActiveDefinition);
