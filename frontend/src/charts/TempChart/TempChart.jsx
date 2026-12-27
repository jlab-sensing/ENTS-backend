import 'chartjs-adapter-luxon';
import { DateTime } from 'luxon';
import PropTypes from 'prop-types';
import { React } from 'react';
import { getAxisBoundsAndStepValues } from '../alignAxis';
import { getNonStreamTimeDomain } from '../timeDomain';
import ChartWrapper from '../ChartWrapper';

export default function TempChart({ data, unit = '°C', stream, startDate, endDate, onResampleChange, resample }) {
  const { leftYMin, leftYMax, leftYStep } = getAxisBoundsAndStepValues(data.datasets, [], 10, 5);
  const nonStreamXDomain = getNonStreamTimeDomain(stream, startDate, endDate);

  const chartOptions = {
    maintainAspectRatio: false,
    responsive: true,
    parsing: false,
    scales: {
      x: {
        position: 'bottom',
        title: {
          display: true,
          text: 'Time',
        },
        type: 'time',
        ticks: {
          autoSkip: false,
          autoSkipPadding: 50,
          maxRotation: 0,
          major: {
            enabled: true,
          },
        },
        time: {
          displayFormats: {
            hour: 'hh:mm a',
            day: 'MM/dd',
          },
        },
        ...nonStreamXDomain,
      },
      y: {
        type: 'linear',
        position: 'left',
        ticks: {
          stepSize: leftYStep,
        },
        min: leftYMin,
        max: leftYMax,
        title: {
          display: true,
          text: `Temperature (${unit})`,
        },
      },
    },
  };

  const streamChartOptions = {
    maintainAspectRatio: false,
    responsive: true,
    scales: {
      x: {
        position: 'bottom',
        title: {
          display: true,
          text: 'Time',
        },
        type: 'time',
        ticks: {
          autoSkip: true,
          autoSkipPadding: 50,
          maxRotation: 0,
          major: {
            enabled: true,
          },
          padding: 15,
        },
        grid: {
          tickLength: 15,
        },
        time: {
          displayFormats: {
            second: 'hh:mm:ss',
            minute: 'hh:mm',
            hour: 'hh:mm a',
            day: 'D',
          },
        },
        suggestedMin: DateTime.now().minus({ second: 10 }).toJSON(),
        suggestedMax: DateTime.now().toJSON(),
      },
      y: {
        type: 'linear',
        grace: '10%',
        position: 'left',
        title: {
          display: true,
          text: `Temperature (${unit})`,
        },
      },
    },
  };

  return (
    <ChartWrapper
      id='temp'
      data={data}
      options={stream ? streamChartOptions : chartOptions}
      stream={stream}
      onResampleChange={onResampleChange}
      resample={resample}
    />
  );
}
TempChart.propTypes = {
  data: PropTypes.object,
  unit: PropTypes.string,
  stream: PropTypes.bool,
  startDate: PropTypes.object,
  endDate: PropTypes.object,
  onResampleChange: PropTypes.func,
  resample: PropTypes.oneOf(['none', 'hour', 'day']),
};
