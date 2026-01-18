import "./LoaderSpinner.scss";

import { CircularProgress } from "@mui/material";
import { LoaderVariantEnum } from "src/shared/types/types";

interface LoaderSpinnerProps {
  style?: React.CSSProperties;
  position?: "absolute" | "fixed" | "relative";
  variant?: LoaderVariantEnum;
}

const LoaderSpinner = (props: LoaderSpinnerProps) => {
  const { style, position, variant = LoaderVariantEnum.Dots } = props;

  const renderLoader = () => {
    switch (variant) {
      case LoaderVariantEnum.Dots:
        return (
          <div
            style={{
              ...style,
              position,
            }}
            className={`loader-spinner-dots ${
              position === "absolute" ? "absolute" : ""
            }`}
          >
            <span></span>
            <span></span>
            <span></span>
          </div>
        );
      default:
        return (
          <div
            style={{
              ...style,
              position,
            }}
            className="loader-spinner-wrapper flex justify--center align--center"
          >
            <CircularProgress color="primary" />
          </div>
        );
    }
  };

  return renderLoader();
};

export default LoaderSpinner;
