import {
  Info,
  MenuBook,
  TipsAndUpdates,
  WarningAmber,
} from "@mui/icons-material";
import { Box, Typography } from "@mui/material";
import { ReactNode } from "react";
import { primaryColor } from "src/application/shared/themes";

type CalloutVariant = "pro-tip" | "warning" | "note" | "qs-term";

interface InfoCalloutProps {
  variant: CalloutVariant;
  title?: string;
  children: ReactNode;
}

const variantConfig: Record<
  CalloutVariant,
  { icon: ReactNode; color: string; bgColor: string; defaultTitle: string }
> = {
  "pro-tip": {
    icon: <TipsAndUpdates />,
    color: primaryColor,
    bgColor: `${primaryColor}12`,
    defaultTitle: "Pro Tip",
  },
  warning: {
    icon: <WarningAmber />,
    color: "#ed6c02",
    bgColor: "#ed6c0212",
    defaultTitle: "Common Mistake",
  },
  note: {
    icon: <Info />,
    color: "#0288d1",
    bgColor: "#0288d112",
    defaultTitle: "Note",
  },
  "qs-term": {
    icon: <MenuBook />,
    color: "#757575",
    bgColor: "#75757512",
    defaultTitle: "QS Terminology",
  },
};

const InfoCallout = ({ variant, title, children }: InfoCalloutProps) => {
  const config = variantConfig[variant];
  const displayTitle = title ?? config.defaultTitle;

  return (
    <Box
      sx={{
        display: "flex",
        gap: 2,
        p: 2.5,
        borderLeft: `4px solid ${config.color}`,
        bgcolor: config.bgColor,
        borderRadius: "0 4px 4px 0",
        my: 2,
      }}
    >
      <Box
        sx={{
          color: config.color,
          mt: 0.25,
          "& svg": { fontSize: 22 },
          flexShrink: 0,
        }}
      >
        {config.icon}
      </Box>
      <Box>
        <Typography
          variant="subtitle2"
          sx={{ fontWeight: 700, color: config.color, mb: 0.5 }}
        >
          {displayTitle}
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            lineHeight: 1.7
          }}>
          {children}
        </Typography>
      </Box>
    </Box>
  );
};

export default InfoCallout;
