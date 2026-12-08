"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect } from "react";

export function MotionNumber({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  const count = useMotionValue(0);
  const prefersReducedMotion = useReducedMotion();
  const rounded = useTransform(count, (latest) =>
    Math.round(latest).toLocaleString()
  );

  useEffect(() => {
    if (prefersReducedMotion) {
      count.set(value);
      return;
    }

    const controls = animate(count, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
    });
    return () => controls.stop();
  }, [count, prefersReducedMotion, value]);

  return (
    <motion.span className={className} aria-label={value.toLocaleString()}>
      {rounded}
    </motion.span>
  );
}
