import { AxiosError } from "axios"

function extractErrorMessage(err: Error): string {
  if (err instanceof AxiosError) {
    const data: unknown = err.response?.data
    const errDetail =
      typeof data === "object" && data !== null && "detail" in data
        ? data.detail
        : undefined
    if (Array.isArray(errDetail)) {
      const first: unknown = errDetail[0]
      if (
        typeof first === "object" &&
        first !== null &&
        "msg" in first &&
        typeof first.msg === "string"
      ) {
        return first.msg
      }
    }
    if (typeof errDetail === "string") {
      return errDetail
    }
    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof data.message === "string"
    ) {
      return data.message
    }
    return err.message
  }
  return "Something went wrong."
}

export const handleError = function (this: (msg: string) => void, err: Error) {
  const errorMessage = extractErrorMessage(err)
  this(errorMessage)
}

export const getInitials = (name: string): string => {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
}
