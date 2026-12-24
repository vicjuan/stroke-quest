import { analyze } from "./vision";
onmessage = ({ data }) => postMessage(analyze(data.image, data.points));
