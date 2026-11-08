import { Avatar, Box, Card, CardContent, Rating, Typography } from "@mui/material";
import FormatQuoteIcon from "@mui/icons-material/FormatQuote";
import { primaryColor } from "src/application/shared/themes";

interface TestimonialCardProps {
  author: string;
  authorTitle: string;
  quote: string;
  rating: number;
  avatarUrl?: string;
}

const TestimonialCard = ({
  author,
  authorTitle,
  quote,
  rating,
  avatarUrl,
}: TestimonialCardProps) => {
  // Generate initials from author name
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <Card
      variant="outlined"
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        transition: "all 0.3s ease",
        "&:hover": {
          boxShadow: 3,
        },
      }}
    >
      <CardContent sx={{ p: 3, flex: 1, display: "flex", flexDirection: "column" }}>
        {/* Quote Icon */}
        <Box
          sx={{
            color: primaryColor,
            opacity: 0.3,
            mb: 2,
          }}
        >
          <FormatQuoteIcon sx={{ fontSize: 40 }} />
        </Box>

        {/* Quote Text */}
        <Typography
          variant="body1"
          sx={{
            fontStyle: "italic",
            lineHeight: 1.7,
            flex: 1,
            mb: 3,
          }}
        >
          "{quote}"
        </Typography>

        {/* Rating */}
        <Rating
          value={rating}
          readOnly
          size="small"
          sx={{
            mb: 2,
            "& .MuiRating-iconFilled": {
              color: primaryColor,
            },
          }}
        />

        {/* Author Info */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
          <Avatar
            src={avatarUrl}
            sx={{
              width: 48,
              height: 48,
              bgcolor: primaryColor,
              fontWeight: 600,
            }}
          >
            {getInitials(author)}
          </Avatar>
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
              {author}
            </Typography>
            <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>
              {authorTitle}
            </Typography>
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
};

export default TestimonialCard;
