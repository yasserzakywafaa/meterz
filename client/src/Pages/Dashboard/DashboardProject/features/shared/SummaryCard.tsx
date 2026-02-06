import { Card, CardContent, Typography } from "@mui/material";

interface SummaryCardProps {
  title: string;
  value: number;
  unit: string;
  size?: "default" | "compact";
}

const SummaryCard = ({
  title,
  value,
  unit,
  size = "default",
}: SummaryCardProps) => (
  <Card
    sx={{
      height: "100%",
      background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
      color: "white",
      boxShadow: "0 4px 14px rgba(102, 126, 234, 0.25)",
      transition: "transform 0.2s ease, box-shadow 0.2s ease",
      "&:hover": {
        transform: "translateY(-2px)",
        boxShadow: "0 6px 20px rgba(102, 126, 234, 0.35)",
      },
    }}
  >
    <CardContent>
      <Typography
        variant={size === "compact" ? "body2" : "h6"}
        gutterBottom
        sx={{ opacity: 0.9, mb: size === "compact" ? 1 : undefined }}
      >
        {title}
      </Typography>
      <Typography
        variant={size === "compact" ? "h4" : "h3"}
        component="div"
        fontWeight="bold"
      >
        {typeof value === "number" && Number.isFinite(value)
          ? value.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          : value}
      </Typography>
      <Typography
        variant={size === "compact" ? "subtitle2" : "subtitle1"}
        sx={{ opacity: 0.8 }}
      >
        {unit}
      </Typography>
    </CardContent>
  </Card>
);

export default SummaryCard;
